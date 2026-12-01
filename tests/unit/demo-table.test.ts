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

  it('prints a header with build, each test id and result', () => {
    expect(lines[0]).toMatch(/^build\s+TC-01\s+TC-02\s+TC-03\s+result$/);
  });

  it('shows v1 as baseline when everything passed without heals', () => {
    expect(lines[1]).toMatch(/^v1\s+pass\s+pass\s+pass\s+baseline$/);
  });

  it('shows heals and items handed to the agent for v2', () => {
    expect(lines[2]).toMatch(/^v2-drift\s+healed\s+healed\s+needs-review\s+5 heals, 1 for agent review$/);
  });

  it('shows likely bugs and zero heals for v3', () => {
    expect(lines[3]).toMatch(/^v3-bug\s+pass\s+BUG\?\s+BUG\?\s+2 likely bugs, 0 heals$/);
  });

  it('marks a missing result as "-"', () => {
    const out = renderSummary([{ build: 'v1', results: [{ test: 'TC-01', label: 'passed', heals: 0 }] }]);
    expect(out.split('\n')[0]).toMatch(/^build\s+TC-01\s+result$/);
  });
});
