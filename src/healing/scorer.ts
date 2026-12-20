import { ATTRS, type Attr, type Fingerprint, type HealingConfig, type UiNode } from './types.js';
import { IDENTITY_ATTRS, attributeSimilarity } from './similarity.js';

export interface ScoredCandidate {
  node: UiNode;
  score: number;
  evidence: Partial<Record<Attr, number>>;
  /** Why this candidate must not be healed automatically, whatever its score. */
  refuse?: 'every-label-changed' | 'different-row';
}

/** Why the healer did not heal. */
export type RefuseReason =
  | 'below-threshold'
  | 'tie'
  | 'every-label-changed'
  | 'different-row'
  | 'no-candidate'
  /** The best candidate qualified, but its new locator found nothing on the device. */
  | 'new-locator-not-found';

export type HealDecision =
  | { kind: 'healed'; best: ScoredCandidate; runnerUp?: ScoredCandidate }
  | { kind: 'suspect'; top: ScoredCandidate[]; reason: RefuseReason }
  | { kind: 'not-found'; top: ScoredCandidate[]; reason: RefuseReason };

/** Minimum lead the best candidate needs over the runner-up to be healed. */
export const TIE_MARGIN = 0.05;

/** List items look alike; a match without their row context (sibling texts) ranks lower and is never healed. */
export const REPEATED_WITHOUT_CONTEXT_FACTOR = 0.75;

/**
 * True when the element had two or more labels (id, text, content-desc) and none of them survived.
 * What is left is position and type, which says "something is here", not "this is the same element".
 * An element with a single label is exempt: otherwise a plain id rename could never heal.
 */
function everyLabelChanged(evidence: ScoredCandidate['evidence']): boolean {
  const labels = IDENTITY_ATTRS.map((a) => evidence[a]).filter((s) => s !== undefined);
  return labels.length >= 2 && labels.every((s) => s < 1);
}

export function scoreNode(fp: Fingerprint, node: UiNode, weights: HealingConfig['weights']): ScoredCandidate {
  const evidence: Partial<Record<Attr, number>> = {};
  let weighted = 0;
  let totalWeight = 0;
  for (const attr of ATTRS) {
    const sim = attributeSimilarity(attr, fp, node);
    if (sim === null) continue;
    evidence[attr] = sim;
    weighted += weights[attr] * sim;
    totalWeight += weights[attr];
  }
  const hasIdentity = IDENTITY_ATTRS.some((a) => evidence[a] !== undefined);
  let score = !hasIdentity || totalWeight === 0 ? 0 : weighted / totalWeight;
  const differentRow = Boolean(fp.repeated) && (evidence.siblingTexts ?? 0) < 1;
  if (differentRow) score *= REPEATED_WITHOUT_CONTEXT_FACTOR;
  const refuse = differentRow ? 'different-row' : everyLabelChanged(evidence) ? 'every-label-changed' : undefined;
  return { node, score, evidence, ...(refuse && { refuse }) };
}

export function rankCandidates(fp: Fingerprint, nodes: UiNode[], weights: HealingConfig['weights']): ScoredCandidate[] {
  return nodes.map((n) => scoreNode(fp, n, weights)).sort((a, b) => b.score - a.score);
}

export function decide(ranked: ScoredCandidate[], t: HealingConfig['thresholds']): HealDecision {
  const top = ranked.slice(0, 3);
  const best = ranked[0];
  if (!best) return { kind: 'not-found', top, reason: 'no-candidate' };
  const runnerUp = ranked[1];
  const lead = best.score - (runnerUp?.score ?? 0);
  if (best.score >= t.heal && lead > TIE_MARGIN && !best.refuse) {
    return { kind: 'healed', best, ...(runnerUp && { runnerUp }) };
  }
  // Precedence when several apply: the refuse rule, then a tie, then a low score.
  const reason: RefuseReason = best.refuse ?? (lead <= TIE_MARGIN ? 'tie' : 'below-threshold');
  if (best.score >= t.suspect) return { kind: 'suspect', top, reason };
  return { kind: 'not-found', top, reason };
}
