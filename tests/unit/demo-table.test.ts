import { renderSummary } from '../../scripts/demo-table.js';

const rows = [
  { build: 'v1' as const, results: [
    { test: 'TC-01', label: 'passed' as const, heals: 0 },
    { test: 'TC-02', label: 'passed' as const, heals: 0 },
    { test: 'TC-03', label: 'passed' as const, heals: 0 },
  ] },
  { build: 'v2-drift' as const, results: [
    { test: 'TC-01', label: 'passed-healed' as const, heals: 2 },
    { test: 'TC-02', label: 'passed-healed' as const, heals: 1 },
    { test: 'TC-03', label: 'needs-review' as const, heals: 2 },
  ] },
  { build: 'v3-bug' as const, results: [
    { test: 'TC-01', label: 'passed' as const, heals: 0 },
    { test: 'TC-02', label: 'likely-bug' as const, heals: 0 },
    { test: 'TC-03', label: 'likely-bug' as const, heals: 0 },
  ] },
];

describe('renderSummary', () => {
  const lines = renderSummary(rows).split('\n');

  it('prints one column per build', () => {
    expect(lines[0]).toMatch(/^test\s+v1\s+v2-drift\s+v3-bug$/);
  });

  it('prints one row per test with its label on each build', () => {
    expect(lines[1]).toMatch(/^TC-01\s+pass\s+healed\s+pass$/);
    expect(lines[3]).toMatch(/^TC-03\s+pass\s+needs-review\s+BUG\?$/);
  });

  it('ends with a verdict per build', () => {
    const verdicts = lines.slice(-3);
    expect(verdicts[0]).toBe('v1: baseline');
    expect(verdicts[1]).toBe('v2-drift: 5 heals, 1 for agent review');
    expect(verdicts[2]).toBe('v3-bug: 2 likely bugs, 0 heals');
  });

  it('marks a missing result as "-" and sorts data-driven ids naturally', () => {
    const out = renderSummary([
      { build: 'v1', results: [{ test: 'TC-10', label: 'passed', heals: 0 }, { test: 'TC-02 [b]', label: 'passed', heals: 0 }] },
      { build: 'v3-bug', results: [{ test: 'TC-10', label: 'likely-bug', heals: 0 }] },
    ]).split('\n');
    expect(out[1]).toMatch(/^TC-02 \[b\]\s+pass\s+-$/);
    expect(out[2]).toMatch(/^TC-10\s+pass\s+BUG\?$/);
  });
});
