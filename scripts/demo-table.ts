import type { AppBuild } from '../src/config/index.js';
import type { ResultLabel } from '../src/healing/labels.js';
import type { TestOutcome } from '../src/wdio/allure-results.js';

export interface SummaryRow {
  build: AppBuild;
  results: TestOutcome[];
}

const CELL: Record<ResultLabel, string> = {
  passed: 'pass',
  'passed-healed': 'healed',
  flaky: 'flaky',
  'likely-bug': 'BUG?',
  'needs-review': 'needs-review',
  failed: 'FAIL',
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function verdict(row: SummaryRow): string {
  const r = row.results;
  const heals = r.reduce((a, x) => a + x.heals, 0);
  const count = (l: ResultLabel) => r.filter((x) => x.label === l).length;
  if (r.length > 0 && r.every((x) => x.label === 'passed')) return row.build === 'v1' ? 'baseline' : 'all passed, 0 heals';
  const parts: string[] = [];
  if (count('likely-bug')) parts.push(plural(count('likely-bug'), 'likely bug'));
  parts.push(plural(heals, 'heal'));
  if (count('needs-review')) parts.push(`${count('needs-review')} for agent review`);
  if (count('flaky')) parts.push(`${count('flaky')} flaky`);
  if (count('failed')) parts.push(`${count('failed')} failed`);
  return parts.join(', ');
}

/** One row per test, one column per build, then a verdict line per build. */
export function renderSummary(rows: SummaryRow[]): string {
  const tests = [...new Set(rows.flatMap((r) => r.results.map((x) => x.test)))].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );
  const first = Math.max(6, ...tests.map((t) => t.length + 2));
  const pad = (s: string, w: number) => s.padEnd(w);
  const header = [pad('test', first), ...rows.map((r) => pad(r.build, 14))].join('').trimEnd();
  const lines = tests.map((t) =>
    [
      pad(t, first),
      ...rows.map((row) => {
        const o = row.results.find((x) => x.test === t);
        return pad(o ? CELL[o.label] : '-', 14);
      }),
    ]
      .join('')
      .trimEnd(),
  );
  return [header, ...lines, '', ...rows.map((r) => `${r.build}: ${verdict(r)}`)].join('\n');
}
