import type { AppBuild } from '../config/index.js';
import type { HealCandidate, HealEvent, HealLog } from './heal-log.js';
import { ElementNotHealedError, ElementUnusableError } from './labels.js';
import { locatorForNode, nodeForLocator, parsePageSource } from './page-source.js';
import { decide, rankCandidates, type HealDecision, type ScoredCandidate } from './scorer.js';
import { LearnOnNonBaselineError, fingerprintFromNode, saveFingerprint } from './store.js';
import type { ElementSpec, Fingerprint, HealingConfig, KnownLocator, UiNode } from './types.js';

export interface DriverPort<E> {
  find(l: KnownLocator, timeoutMs: number): Promise<E | null>;
  pageSource(): Promise<string>;
  /** base64 PNG */
  screenshot(): Promise<string>;
  isUsable(e: E): Promise<{ enabled: boolean; displayed: boolean }>;
  /** The page-source node that corresponds to a found element (used for learning). */
  nodeOf(e: E, nodes: UiNode[]): Promise<UiNode | undefined>;
}

export interface FinderContext {
  build: AppBuild;
  learn: boolean;
  test: string;
  config: HealingConfig;
  fingerprints: Record<string, Fingerprint>;
  log: HealLog;
  fingerprintsPath?: string;
  /** Elements already learned in this run: the first sighting wins (an element's state can change later, e.g. "ADDED TO CART"). */
  learnedThisRun?: Set<string>;
  onHeal?: (e: HealEvent, png: string, node: UiNode) => Promise<void>;
  /** Called with the top candidates' nodes, best first, just before a refusal is thrown. */
  onRefuse?: (e: HealEvent, png: string, nodes: UiNode[]) => Promise<void>;
}

export const FIRST_LOCATOR_TIMEOUT_MS = 10_000;
export const OTHER_LOCATOR_TIMEOUT_MS = 2_000;

async function assertUsable<E>(port: DriverPort<E>, el: E, name: string): Promise<void> {
  const { enabled, displayed } = await port.isUsable(el);
  if (!displayed) throw new ElementUnusableError(name, 'not-displayed');
  if (!enabled) throw new ElementUnusableError(name, 'disabled');
}

/** Run an evidence hook; a failure to save evidence never changes a test's outcome. */
async function safely(hook: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.warn(`[healing] ${hook}: evidence not saved (${err instanceof Error ? err.message : String(err)})`);
  }
}

function candidateList(top: ScoredCandidate[], nodes: UiNode[]): HealCandidate[] {
  return top.map((c) => ({ locator: locatorForNode(c.node, nodes), score: c.score, bounds: c.node.bounds }));
}

async function refuse<E>(
  port: DriverPort<E>,
  ctx: FinderContext,
  event: HealEvent,
  decision: Exclude<HealDecision, { kind: 'healed' }>,
): Promise<never> {
  ctx.log.record(event);
  const onRefuse = ctx.onRefuse;
  if (onRefuse && decision.top.length > 0) {
    await safely('onRefuse', async () => onRefuse(event, await port.screenshot(), decision.top.map((c) => c.node)));
  }
  throw new ElementNotHealedError(event.element, decision);
}

export async function findHealable<E>(
  port: DriverPort<E>,
  spec: ElementSpec,
  ctx: FinderContext,
  opts: { timeoutMs?: number; requireUsable?: boolean } = {},
): Promise<E> {
  if (ctx.learn && ctx.build !== 'v1') throw new LearnOnNonBaselineError(ctx.build);
  const requireUsable = opts.requireUsable ?? true;

  for (const [i, locator] of spec.locators.entries()) {
    const timeout = i === 0 ? (opts.timeoutMs ?? FIRST_LOCATOR_TIMEOUT_MS) : OTHER_LOCATOR_TIMEOUT_MS;
    const el = await port.find(locator, timeout);
    if (!el) continue;
    if (ctx.learn && !ctx.learnedThisRun?.has(spec.name)) {
      const nodes = parsePageSource(await port.pageSource());
      const node = nodeForLocator(locator, nodes) ?? (await port.nodeOf(el, nodes));
      if (node) {
        const fp = fingerprintFromNode(spec.name, node, ctx.build, nodes, { volatileText: spec.volatileText });
        saveFingerprint(fp, { build: ctx.build, learn: true, path: ctx.fingerprintsPath });
        ctx.fingerprints[spec.name] = fp;
        ctx.learnedThisRun?.add(spec.name);
      }
    }
    if (requireUsable) await assertUsable(port, el, spec.name);
    return el;
  }

  const fp = ctx.fingerprints[spec.name];
  const base: Omit<HealEvent, 'decision'> = {
    test: ctx.test,
    element: spec.name,
    build: ctx.build,
    oldLocators: spec.locators,
    at: new Date().toISOString(),
  };
  if (!fp) {
    const decision = { kind: 'not-found' as const, top: [], reason: 'no-candidate' as const };
    return refuse(port, ctx, { ...base, decision: 'not-found', reason: 'no-candidate' }, decision);
  }

  const nodes = parsePageSource(await port.pageSource());
  const ranked = rankCandidates(fp, nodes, ctx.config.weights);
  const decision = decide(ranked, ctx.config.thresholds);

  if (decision.kind !== 'healed') {
    const event: HealEvent = { ...base, decision: decision.kind, reason: decision.reason, candidates: candidateList(decision.top, nodes) };
    return refuse(port, ctx, event, decision);
  }

  const newLocator = locatorForNode(decision.best.node, nodes);
  const el = await port.find(newLocator, OTHER_LOCATOR_TIMEOUT_MS);
  if (!el) {
    const notFound = { kind: 'not-found' as const, top: [decision.best], reason: 'new-locator-not-found' as const };
    const event: HealEvent = { ...base, decision: 'not-found', reason: notFound.reason, candidates: candidateList(notFound.top, nodes) };
    return refuse(port, ctx, event, notFound);
  }
  const event: HealEvent = {
    ...base,
    decision: 'healed',
    newLocator,
    score: decision.best.score,
    evidence: decision.best.evidence,
    candidates: candidateList(ranked.slice(0, 3), nodes),
  };
  ctx.log.record(event);
  const onHeal = ctx.onHeal;
  if (onHeal) await safely('onHeal', async () => onHeal(event, await port.screenshot(), decision.best.node));
  if (requireUsable) await assertUsable(port, el, spec.name);
  return el;
}
