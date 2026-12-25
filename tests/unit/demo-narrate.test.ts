import path from 'node:path';
import type { Mutation } from '../../drift/apply.js';
import { preflight, renderScene, runFailure, runOutputs, type SceneRun } from '../../scripts/demo-narrate.js';
import { SCENES } from '../../scripts/demo-scenes.js';
import type { HealEvent } from '../../src/healing/heal-log.js';
import type { KnownLocator } from '../../src/healing/types.js';

const PKG = 'com.androidsample.generalstore:id/';
const id = (v: string): KnownLocator => ({ using: 'id', value: `${PKG}${v}` });
const box = { x1: 0, y1: 0, x2: 10, y2: 10 };
const [scene1, scene2, scene3] = SCENES as [(typeof SCENES)[number], (typeof SCENES)[number], (typeof SCENES)[number]];

const mutations: Mutation[] = [
  { op: 'rename-id', from: 'btnLetsShop', to: 'btnStartShopping', note: 'Dev renames the form submit button id' },
  { op: 'rename-id', from: 'nameField', to: 'inputName', note: 'Dev renames the name input id' },
  { op: 'rename-id', from: 'radioFemale', to: 'optionFemale', note: 'Dev renames a gender radio id' },
  { op: 'rename-id', from: 'appbar_btn_cart', to: 'toolbarCartButton', note: 'Dev renames the top-bar cart button id' },
  { op: 'replace-smali-float', from: 55, to: 65, note: 'BUG: Converse All Star is listed at $65 instead of $55' },
  { op: 'add-label', layouts: ['activity_main'], text: 'BUILD v2-drift', note: 'Demo only: shows which build is running' },
];

const healed = (test: string, element: string, from: string, to: string, score: number, next: number): HealEvent => ({
  test,
  element,
  build: 'v2-drift',
  decision: 'healed',
  oldLocators: [id(from)],
  newLocator: id(to),
  score,
  candidates: [
    { locator: id(to), score, bounds: box },
    { locator: id('other'), score: next, bounds: box },
  ],
  at: '',
});

const tc01 = '@smoke TC-01: a valid form opens Products';
const scene1Run: SceneRun = {
  outcome: { test: 'TC-01', label: 'passed-healed', heals: 2 },
  events: [
    healed(tc01, 'form.shopButton', 'btnLetsShop', 'btnStartShopping', 0.849, 0.41),
    healed(tc01, 'form.shopButton', 'btnLetsShop', 'btnStartShopping', 0.849, 0.41),
    healed(tc01, 'form.nameField', 'nameField', 'inputName', 0.815, 0.414),
  ],
  seconds: 38,
};

const tc04 = '@regression TC-04: opening an empty cart shows a toast';
const tie: HealEvent = {
  test: tc04,
  element: 'products.cartButton',
  build: 'v2-drift',
  decision: 'suspect',
  reason: 'tie',
  oldLocators: [id('appbar_btn_cart')],
  candidates: [
    { locator: id('toolbarCartButton'), score: 0.716, bounds: box },
    { locator: id('appbar_btn_back'), score: 0.673, bounds: box },
  ],
  at: '',
};
const scene2Runs: SceneRun[] = [
  {
    outcome: { test: 'TC-04', label: 'needs-review', heals: 1, failure: 'Element "products.cartButton" not found …' },
    events: [healed(tc04, 'form.shopButton', 'btnLetsShop', 'btnStartShopping', 0.849, 0.41), tie],
    seconds: 55,
  },
  { outcome: { test: 'TC-04', label: 'passed-healed', heals: 1 }, events: [], seconds: 41 },
];
const agentLocators = [
  { element: 'products.cartButton', line: "{ using: 'id', value: APP_ID('toolbarCartButton'), addedFor: 'v2-drift' }", commit: '6c263ab' },
];

const scene3Run: SceneRun = {
  outcome: {
    test: 'TC-06 [scroll-deep]',
    label: 'likely-bug',
    heals: 0,
    failure: 'expected "price": 55, "total": 336.97 · received "price": 65, "total": 346.97',
  },
  events: [],
  seconds: 52,
};

describe('renderScene', () => {
  it('scene 1 lists each heal with old → new id, score and next best', () => {
    const { text, unexpected } = renderScene(scene1, { mutations, runs: [scene1Run] });
    expect(unexpected).toBe(false);
    expect(text).toContain('btnLetsShop → btnStartShopping');
    expect(text).toContain('0.85');
    expect(text).toContain('next best 0.41');
    expect(text.match(/healed\s+form\.shopButton/g)).toHaveLength(1); // the same heal twice is shown once
    expect(text).toContain('reports/v2-drift/evidence/TC-01--form.shopButton--healed.png');
  });

  it("scene 2 shows the tie, then the agent's locator and commit", () => {
    const { text, unexpected } = renderScene(scene2, { mutations, runs: scene2Runs, agentLocators });
    expect(unexpected).toBe(false);
    expect(text).toContain('0.716');
    expect(text).toContain('0.673');
    expect(text).toContain('too close to call');
    expect(text).toContain('toolbarCartButton');
    expect(text).toContain('6c263ab');
    expect(text).toContain('reports/v2-drift/evidence/TC-04--products.cartButton--refused.png');
    expect(text.indexOf('0.716')).toBeLessThan(text.indexOf('6c263ab'));
  });

  it('scene 2 keeps the form heals to one line (scene 1 already showed them)', () => {
    const { text } = renderScene(scene2, { mutations, runs: scene2Runs, agentLocators });
    expect(text).not.toMatch(/healed\s+form\.shopButton/);
    expect(text).toContain('also healed: form.shopButton');
  });

  it("scene 2 run B says the refused element was found by a known locator, and why it is still 'healed'", () => {
    const runB: SceneRun = { ...scene2Runs[1]!, events: [healed(tc04, 'form.shopButton', 'btnLetsShop', 'btnStartShopping', 0.849, 0.41)] };
    const { text } = renderScene(scene2, { mutations, runs: [scene2Runs[0]!, runB], agentLocators });
    const runBText = text.slice(text.indexOf('Run B'));
    expect(runBText).toContain('found    products.cartButton');
    expect(runBText).toContain('also healed: form.shopButton');
    expect(runBText).not.toContain('nothing to heal');
  });

  it('scene 3 shows the failure line and the bug report', () => {
    const bugReport = { path: 'reports/bugs/v3-bug-TC-06.md', title: 'Converse All Star is listed at $65.0; the catalogue price is $55' };
    const { text, unexpected } = renderScene(scene3, { mutations, runs: [scene3Run], bugReport });
    expect(unexpected).toBe(false);
    expect(text).toContain('received "price": 65');
    expect(text).toContain('reports/bugs/v3-bug-TC-06.md');
    expect(text).toContain(bugReport.title);
    expect(text).toContain('55 → 65');
  });

  it('scene 3 without a bug report', () => {
    const { text } = renderScene(scene3, { mutations, runs: [scene3Run] });
    expect(text).toContain('no bug report yet');
    expect(text).toContain('run /heal v3-bug');
  });

  it('renders UNEXPECTED when the outcome differs', () => {
    const refusedInstead: SceneRun = { ...scene1Run, outcome: { test: 'TC-01', label: 'needs-review', heals: 0 } };
    const { text, unexpected } = renderScene(scene1, { mutations, runs: [refusedInstead] });
    expect(unexpected).toBe(true);
    expect(text).toContain('UNEXPECTED');
    expect(text).toContain('Needs review');
  });

  it('renders UNEXPECTED when a run produced no result for the test', () => {
    const { text, unexpected } = renderScene(scene1, { mutations, runs: [{ outcome: undefined, events: [], seconds: 3 }] });
    expect(unexpected).toBe(true);
    expect(text).toContain('no result');
  });

  it('What changed skips add-label', () => {
    const { text } = renderScene(scene1, { mutations, runs: [scene1Run] });
    expect(text).toContain('Dev renames the form submit button id');
    expect(text).not.toContain('BUILD v2-drift');
    expect(text).not.toContain('Demo only');
  });
});

describe('preflight', () => {
  const apk = () => true;
  it('reports a missing device', () => {
    const err = preflight('v2-drift', { adbDevices: () => 'List of devices attached\n\n', apkExists: apk });
    expect(err).toMatch(/No Android device/);
  });

  it('reports a device that is not ready', () => {
    expect(preflight('v2-drift', { adbDevices: () => 'List of devices attached\nemulator-5554\toffline\n', apkExists: apk })).toMatch(
      /No Android device/,
    );
  });

  it('reports adb missing', () => {
    const adbDevices = () => {
      throw new Error('spawn adb ENOENT');
    };
    expect(preflight('v2-drift', { adbDevices, apkExists: apk })).toMatch(/adb/);
  });

  it('reports a missing APK', () => {
    const err = preflight('v3-bug', { adbDevices: () => 'List of devices attached\nemulator-5554\tdevice\n', apkExists: () => false });
    expect(err).toMatch(/general-store-v3-bug\.apk.*npm run builds/);
  });

  it('passes when the device and APK are there', () => {
    expect(preflight('v2-drift', { adbDevices: () => 'List of devices attached\nemulator-5554\tdevice\n', apkExists: apk })).toBeNull();
  });
});

describe('runner safety', () => {
  const ready = 'List of devices attached\nemulator-5554\tdevice\n';
  it('preflight names a leftover Appium on port 4723 and how to stop it', () => {
    const err = preflight('v2-drift', { adbDevices: () => ready, apkExists: () => true, appiumPortInUse: () => true });
    expect(err).toMatch(/4723/);
    expect(err).toMatch(/lsof -ti tcp:4723 \| xargs kill/);
  });

  it('runFailure reports a wdio that never started or was killed, not ordinary test failures', () => {
    expect(runFailure({ error: new Error('spawn npx ENOENT'), status: null, signal: null })).toMatch(/ENOENT/);
    expect(runFailure({ status: null, signal: 'SIGINT' })).toMatch(/SIGINT/);
    expect(runFailure({ status: 1, signal: null })).toBeNull();
    expect(runFailure({ status: 0, signal: null })).toBeNull();
  });

  it('runOutputs lists the files a run writes, so stale ones are removed before it starts', () => {
    const files = runOutputs('v2-drift').map((f) => f.split(path.sep).slice(-3).join('/'));
    expect(files).toEqual(['reports/v2-drift/results.json', 'reports/v2-drift/heal-report.json', 'reports/v2-drift/evidence']);
  });
});
