import { AssertionError } from 'node:assert';
import type { HealEvent } from '../../src/healing/heal-log.js';
import { ElementNotHealedError, ElementUnusableError, classifyError, labelResult } from '../../src/healing/labels.js';

const heal = (decision: HealEvent['decision']): HealEvent => ({
  test: 't',
  element: 'e',
  build: 'v2-drift',
  decision,
  oldLocators: [],
  at: '',
});

describe('classifyError', () => {
  it('maps a suspect heal failure to suspect', () => {
    const err = new ElementNotHealedError('cart.proceed', { kind: 'suspect', top: [], reason: 'tie' });
    expect(classifyError(err)).toBe('suspect');
  });
  it('maps a not-found heal failure to not-found', () => {
    expect(classifyError(new ElementNotHealedError('x', { kind: 'not-found', top: [], reason: 'no-candidate' }))).toBe('not-found');
  });
  it('maps a disabled element to element-unusable', () => {
    expect(classifyError(new ElementUnusableError('cart.proceed', 'disabled'))).toBe('element-unusable');
  });
  it('maps node and expect-style assertion errors to assertion', () => {
    expect(classifyError(new AssertionError({ message: 'x' }))).toBe('assertion');
    const jestLike = Object.assign(new Error('expect(received).toBe(expected)'), { matcherResult: { pass: false } });
    expect(classifyError(jestLike)).toBe('assertion');
  });
  it('classifies a serialised heal error by its code, not its wording', () => {
    const suspect = Object.assign(new Error('Element "x" could not be matched confidently [heal:suspect]'), { name: 'ElementNotHealedError' });
    const missing = Object.assign(new Error('Element "x" is gone [heal:not-found]'), { name: 'ElementNotHealedError' });
    expect(classifyError(suspect)).toBe('suspect');
    expect(classifyError(missing)).toBe('not-found');
    expect(new ElementNotHealedError('x', { kind: 'suspect', top: [], reason: 'tie' }).message).toContain('[heal:suspect]');
  });
  it('maps anything else to other', () => {
    expect(classifyError(new Error('socket hang up'))).toBe('other');
  });
});

describe('labelResult', () => {
  it('passed with no heals → passed', () => {
    expect(labelResult({ passed: true, attempts: 0, heals: [] })).toBe('passed');
  });
  it('passed with a heal → passed-healed', () => {
    expect(labelResult({ passed: true, attempts: 0, heals: [heal('healed')] })).toBe('passed-healed');
  });
  it('failed then passed on retry → flaky, even if healed', () => {
    expect(labelResult({ passed: true, attempts: 1, heals: [heal('healed')] })).toBe('flaky');
  });
  it('suspect heal → needs-review', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [heal('suspect')], failure: 'suspect' })).toBe('needs-review');
  });
  it('element not found (e.g. needs scrolling) → needs-review, never likely-bug', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [heal('not-found')], failure: 'not-found' })).toBe('needs-review');
  });
  it('assertion failure with no suspect heal → likely-bug', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [heal('healed')], failure: 'assertion' })).toBe('likely-bug');
  });
  it('disabled element → likely-bug', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [], failure: 'element-unusable' })).toBe('likely-bug');
  });
  it('assertion failure after a suspect heal → needs-review', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [heal('suspect')], failure: 'assertion' })).toBe('needs-review');
  });
  it('unknown failure → failed', () => {
    expect(labelResult({ passed: false, attempts: 1, heals: [], failure: 'other' })).toBe('failed');
  });
});
