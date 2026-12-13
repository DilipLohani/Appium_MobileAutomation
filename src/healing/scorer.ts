import { ATTRS, type Attr, type Fingerprint, type HealingConfig, type UiNode } from './types.js';
import { IDENTITY_ATTRS, attributeSimilarity } from './similarity.js';

export interface ScoredCandidate {
  node: UiNode;
  score: number;
  evidence: Partial<Record<Attr, number>>;
}

export type HealDecision =
  | { kind: 'healed'; best: ScoredCandidate }
  | { kind: 'suspect'; top: ScoredCandidate[] }
  | { kind: 'not-found'; top: ScoredCandidate[] };

/** Minimum lead the best candidate needs over the runner-up to be healed. */
export const TIE_MARGIN = 0.05;

/** List items look alike; without their row context (sibling texts) a match is never confident. */
export const REPEATED_WITHOUT_CONTEXT_FACTOR = 0.75;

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
  if (fp.repeated && (evidence.siblingTexts ?? 0) < 1) score *= REPEATED_WITHOUT_CONTEXT_FACTOR;
  return { node, score, evidence };
}

export function rankCandidates(fp: Fingerprint, nodes: UiNode[], weights: HealingConfig['weights']): ScoredCandidate[] {
  return nodes.map((n) => scoreNode(fp, n, weights)).sort((a, b) => b.score - a.score);
}

export function decide(ranked: ScoredCandidate[], t: HealingConfig['thresholds']): HealDecision {
  const top = ranked.slice(0, 3);
  const best = ranked[0];
  if (!best) return { kind: 'not-found', top };
  const lead = best.score - (ranked[1]?.score ?? 0);
  if (best.score >= t.heal && lead > TIE_MARGIN) return { kind: 'healed', best };
  if (best.score >= t.suspect) return { kind: 'suspect', top };
  return { kind: 'not-found', top };
}
