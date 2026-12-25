/** Pure helpers around Allure result files (no WebdriverIO imports, unit-tested). */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { REPO_ROOT, type AppBuild } from '../config/index.js';
import type { ResultLabel } from '../healing/labels.js';
import type { Bounds } from '../healing/types.js';

export interface TestOutcome {
  test: string;
  label: ResultLabel;
  heals: number;
  /** First line of the error message, max 160 chars; only when the test failed. */
  failure?: string;
}

export const EPIC_FOR_LABEL: Record<ResultLabel, string> = {
  passed: 'Passed',
  'passed-healed': 'Passed (healed)',
  flaky: 'Flaky',
  'likely-bug': 'Likely bug',
  'needs-review': 'Needs review',
  failed: 'Failed',
};

export const CATEGORIES: { name: string; matchedStatuses: string[]; messageRegex?: string }[] = [
  {
    name: 'Needs review (drift Level 1 would not heal)',
    matchedStatuses: ['failed', 'broken'],
    messageRegex: '[\\s\\S]*(needs review|no similar element on screen)[\\s\\S]*',
  },
  {
    name: 'Likely bug',
    matchedStatuses: ['failed', 'broken'],
    messageRegex: '[\\s\\S]*(was found but is (disabled|not-displayed)|expect\\(|Expected|AssertionError)[\\s\\S]*',
  },
];

/** "TC-06 [scroll-deep]" for a data-driven test, "TC-01" otherwise. */
export const testId = (title: string): string => /TC-\d+(?: \[[^\]]+\])?/.exec(title)?.[0] ?? title;

type AllureResult = { name: string; labels: { name: string; value: string }[] };

export function annotateAllureResults(dir: string, build: AppBuild, outcomes: TestOutcome[]): void {
  if (!existsSync(dir)) return;
  const byId = new Map(outcomes.map((o) => [o.test, o]));
  for (const file of readdirSync(dir).filter((f) => f.endsWith('-result.json'))) {
    const full = path.join(dir, file);
    const result = JSON.parse(readFileSync(full, 'utf8')) as AllureResult;
    const outcome = byId.get(testId(result.name));
    if (!outcome) continue;
    result.labels = [
      ...result.labels.filter((l) => l.name !== 'epic'),
      { name: 'epic', value: EPIC_FOR_LABEL[outcome.label] },
      { name: 'tag', value: outcome.label },
      { name: 'tag', value: `build:${build}` },
    ];
    writeFileSync(full, JSON.stringify(result));
  }
}

export function writeCategories(dir: string): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'categories.json'), JSON.stringify(CATEGORIES, null, 2));
}

export type Rgb = [number, number, number];
export const RED: Rgb = [255, 0, 0];
export const GREEN: Rgb = [0, 200, 80];
export const AMBER: Rgb = [255, 170, 0];

/** Returns a copy of the base64 PNG with a rectangle (red unless `rgb` is given) drawn on `b`. */
export function outlineBounds(pngBase64: string, b: Bounds, thickness = 6, rgb: Rgb = RED): string {
  const png = PNG.sync.read(Buffer.from(pngBase64, 'base64'));
  const set = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
    const i = (y * png.width + x) * 4;
    png.data[i] = rgb[0];
    png.data[i + 1] = rgb[1];
    png.data[i + 2] = rgb[2];
    png.data[i + 3] = 255;
  };
  for (let t = 0; t < thickness; t++) {
    for (let x = b.x1; x <= b.x2; x++) {
      set(x, b.y1 + t);
      set(x, b.y2 - t);
    }
    for (let y = b.y1; y <= b.y2; y++) {
      set(b.x1 + t, y);
      set(b.x2 - t, y);
    }
  }
  return PNG.sync.write(png).toString('base64');
}

const fileSafe = (s: string) => s.replace(/[[\]\s]/g, '_');

/** reports/<build>/evidence/<testId>--<element>--<kind>.png, with brackets and spaces made file-safe. */
export function evidencePath(build: AppBuild, test: string, element: string, kind: 'healed' | 'refused'): string {
  return path.join(REPO_ROOT, 'reports', build, 'evidence', `${fileSafe(testId(test))}--${fileSafe(element)}--${kind}.png`);
}

export const FAILURE_LINE_MAX = 160;

/**
 * expect() messages start with a generic matcher header ("expect(received).toBe(expected) …");
 * the facts are below it: "Expected:/Received:" lines, or a diff whose -/+ lines differ.
 */
function expectSummary(lines: string[]): string | undefined {
  const tail = (prefix: string) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim();
  const [exp, rec] = [tail('Expected:'), tail('Received:')];
  if (exp !== undefined && rec !== undefined) return `expected ${exp} · received ${rec}`;
  const changed = (sign: string) =>
    lines
      .filter((l) => l.startsWith(sign) && !/^[-+] (Expected|Received)\b/.test(l))
      .map((l) => l.slice(1).trim().replace(/,$/, ''));
  const [minus, plus] = [changed('-'), changed('+')];
  if (minus.length && plus.length) return `expected ${minus.join(', ')} · received ${plus.join(', ')}`;
  return undefined;
}

/** One line saying why a test failed, at most FAILURE_LINE_MAX chars. */
export function failureLine(error: unknown): string | undefined {
  if (error === undefined || error === null) return undefined;
  const message = error instanceof Error ? error.message : typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
  const lines = message.split('\n');
  const line = (/^expect\(/.test(lines[0]!) && expectSummary(lines)) || lines[0]!.trim();
  return line.slice(0, FAILURE_LINE_MAX);
}

/** Number of distinct elements healed in a test (retry attempts heal the same elements again). */
export function countHeals(events: { element: string; decision: string }[]): number {
  return new Set(events.filter((e) => e.decision === 'healed').map((e) => e.element)).size;
}

/**
 * Counts attempts per test within a worker. WebdriverIO's `result.retries` does not reflect Mocha
 * retries (it reports 0), so the hook asks this tracker how many attempts came before.
 */
export class AttemptTracker {
  private readonly seen = new Map<string, number>();

  /** Returns the number of earlier attempts of `test` and records this one. */
  next(test: string): number {
    const before = this.seen.get(test) ?? 0;
    this.seen.set(test, before + 1);
    return before;
  }
}
