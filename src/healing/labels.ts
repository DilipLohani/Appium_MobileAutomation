import type { HealEvent } from './heal-log.js';
import type { HealDecision } from './scorer.js';

export type FailureKind = 'assertion' | 'element-unusable' | 'not-found' | 'suspect' | 'other';
export type ResultLabel = 'passed' | 'passed-healed' | 'flaky' | 'likely-bug' | 'needs-review' | 'failed';

export class ElementNotHealedError extends Error {
  constructor(
    readonly element: string,
    readonly decision: Exclude<HealDecision, { kind: 'healed' }>,
  ) {
    super(
      decision.kind === 'suspect'
        ? `Element "${element}" not found; a similar element exists but confidence is too low to heal (needs review). [heal:suspect]`
        : `Element "${element}" not found and no similar element on screen. [heal:not-found]`,
    );
    this.name = 'ElementNotHealedError';
  }
}

export class ElementUnusableError extends Error {
  constructor(
    readonly element: string,
    readonly reason: 'disabled' | 'not-displayed',
  ) {
    super(`Element "${element}" was found but is ${reason}.`);
    this.name = 'ElementUnusableError';
  }
}

export function classifyError(err: unknown): FailureKind {
  if (err instanceof ElementNotHealedError) return err.decision.kind === 'suspect' ? 'suspect' : 'not-found';
  if (err instanceof ElementUnusableError) return 'element-unusable';
  if (err instanceof Error) {
    // Errors that crossed a process boundary lose their class; the code in the message survives.
    if (err.name === 'ElementNotHealedError') return err.message.includes('[heal:suspect]') ? 'suspect' : 'not-found';
    if (err.name === 'ElementUnusableError') return 'element-unusable';
    if (err.name.includes('AssertionError') || 'matcherResult' in err) return 'assertion';
  }
  return 'other';
}

export function labelResult(r: { passed: boolean; attempts: number; heals: HealEvent[]; failure?: FailureKind }): ResultLabel {
  if (r.passed) {
    if (r.attempts > 0) return 'flaky';
    return r.heals.some((h) => h.decision === 'healed') ? 'passed-healed' : 'passed';
  }
  if (r.failure === 'suspect' || r.failure === 'not-found') return 'needs-review';
  if (r.failure === 'assertion' || r.failure === 'element-unusable') {
    return r.heals.some((h) => h.decision === 'suspect') ? 'needs-review' : 'likely-bug';
  }
  return 'failed';
}
