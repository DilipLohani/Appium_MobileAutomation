import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  AttemptTracker,
  CATEGORIES,
  annotateAllureResults,
  evidencePath,
  failureLine,
  outlineBounds,
  testId,
  writeCategories,
} from '../../src/wdio/allure-results.js';

function resultFile(dir: string, name: string) {
  const file = path.join(dir, `${name.replace(/\W/g, '')}-result.json`);
  writeFileSync(file, JSON.stringify({ name, status: 'passed', labels: [{ name: 'suite', value: 'x' }] }));
  return file;
}

describe('annotateAllureResults', () => {
  it('adds the heal label as epic + tag and the build label to matching results', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'allure-'));
    const f = resultFile(dir, '@smoke TC-01: submitting a valid form opens the products screen');
    annotateAllureResults(dir, 'v2-drift', [{ test: 'TC-01', label: 'passed-healed', heals: 2 }]);
    const labels = JSON.parse(readFileSync(f, 'utf8')).labels as { name: string; value: string }[];
    expect(labels).toContainEqual({ name: 'epic', value: 'Passed (healed)' });
    expect(labels).toContainEqual({ name: 'tag', value: 'passed-healed' });
    expect(labels).toContainEqual({ name: 'tag', value: 'build:v2-drift' });
    expect(labels).toContainEqual({ name: 'suite', value: 'x' });
  });

  it('leaves results of other tests untouched', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'allure-'));
    const f = resultFile(dir, '@regression TC-02: something');
    annotateAllureResults(dir, 'v1', [{ test: 'TC-01', label: 'passed', heals: 0 }]);
    expect(JSON.parse(readFileSync(f, 'utf8')).labels).toHaveLength(1);
  });
});

describe('writeCategories', () => {
  it('writes categories for needs-review and likely-bug failures', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'allure-'));
    writeCategories(dir);
    const cats = JSON.parse(readFileSync(path.join(dir, 'categories.json'), 'utf8')) as typeof CATEGORIES;
    expect(cats.map((c) => c.name)).toEqual(['Needs review (drift Level 1 would not heal)', 'Likely bug']);
    expect(new RegExp(cats[0]!.messageRegex!).test('Element "x" not found; ... too low to heal (needs review).')).toBe(true);
    expect(new RegExp(cats[1]!.messageRegex!).test('Element "cart.proceedButton" was found but is disabled.')).toBe(true);
  });
});

describe('outlineBounds', () => {
  it('draws a red outline on the given bounds and leaves the inside untouched', () => {
    const png = new PNG({ width: 20, height: 20 });
    png.data.fill(255);
    const out = PNG.sync.read(Buffer.from(outlineBounds(PNG.sync.write(png).toString('base64'), { x1: 5, y1: 5, x2: 15, y2: 15 }, 2), "base64"));
    const px = (x: number, y: number) => Array.from(out.data.subarray((y * 20 + x) * 4, (y * 20 + x) * 4 + 3));
    expect(px(5, 10)).toEqual([255, 0, 0]);
    expect(px(10, 10)).toEqual([255, 255, 255]);
  });

  it('outlineBounds draws in the given colour', () => {
    const png = new PNG({ width: 20, height: 20 });
    png.data.fill(255);
    const green: [number, number, number] = [0, 200, 80];
    const out = PNG.sync.read(Buffer.from(outlineBounds(PNG.sync.write(png).toString('base64'), { x1: 5, y1: 5, x2: 15, y2: 15 }, 2, green), 'base64'));
    expect(Array.from(out.data.subarray((10 * 20 + 5) * 4, (10 * 20 + 5) * 4 + 3))).toEqual(green);
  });
});

describe('evidence files', () => {
  it('evidencePath sanitises element names', () => {
    const p = evidencePath('v3-bug', 'TC-06 [scroll-deep]: an item deep in the list', 'products.addToCart[Converse All Star]', 'refused');
    expect(p).toMatch(/reports\/v3-bug\/evidence\/TC-06__scroll-deep_--products\.addToCart_Converse_All_Star_--refused\.png$/);
  });

  it('failureLine keeps the first line of the message, at most 160 chars', () => {
    expect(failureLine(new Error('Expected $55.0\nReceived $65.0'))).toBe('Expected $55.0');
    expect(failureLine(new Error('x'.repeat(300)))).toHaveLength(160);
    expect(failureLine(undefined)).toBeUndefined();
    expect(failureLine('plain string')).toBe('plain string');
  });

  it('failureLine reads expected and received from an expect() message, not its matcher header', () => {
    const toBe = new Error('expect(received).toBe(expected) // Object.is equality\n\nExpected: "Please enter your name"\nReceived: "Please enter you name"');
    expect(failureLine(toBe)).toBe('expected "Please enter your name" · received "Please enter you name"');
    const toEqual = new Error(
      'expect(received).toEqual(expected) // deep equality\n\n- Expected  - 2\n+ Received  + 2\n\n  Object {\n' +
        '    "items": Array [\n      Object {\n        "name": "Converse All Star",\n-       "price": 55,\n+       "price": 65,\n      },\n' +
        '    ],\n-   "total": 336.97,\n+   "total": 346.97,\n  }',
    );
    expect(failureLine(toEqual)).toBe('expected "price": 55, "total": 336.97 · received "price": 65, "total": 346.97');
  });
});

describe('countHeals', () => {
  it('counts each healed element once, even across retry attempts', async () => {
    const { countHeals } = await import('../../src/wdio/allure-results.js');
    const ev = (element: string, decision: 'healed' | 'suspect') => ({ test: 't', element, build: 'v2-drift' as const, decision, oldLocators: [], at: '' });
    expect(countHeals([ev('a', 'healed'), ev('b', 'healed'), ev('a', 'healed'), ev('c', 'suspect')])).toBe(2);
  });
});

describe('testId', () => {
  it('keeps the data variant so data-driven tests do not overwrite each other', () => {
    expect(testId('@regression TC-06 [scroll-deep]: cart lists exactly the chosen products')).toBe('TC-06 [scroll-deep]');
    expect(testId('@smoke TC-01: a valid form opens Products')).toBe('TC-01');
  });
});

describe('AttemptTracker', () => {
  it('counts earlier attempts of the same test, so a pass after a failure is labelled flaky', () => {
    const t = new AttemptTracker();
    expect(t.next('TC-06 [a]')).toBe(0);
    expect(t.next('TC-06 [a]')).toBe(1);
    expect(t.next('TC-06 [b]')).toBe(0);
  });
});
