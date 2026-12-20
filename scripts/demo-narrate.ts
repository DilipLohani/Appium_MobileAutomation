/**
 * Pure rendering of a demo scene from what its run produced (results + heal events). No I/O
 * except preflight's injected probes, so every line the demo prints is unit-tested.
 */
import path from 'node:path';
import type { Mutation } from '../drift/apply.js';
import { REPO_ROOT, appPath, type AppBuild } from '../src/config/index.js';
import type { HealEvent } from '../src/healing/heal-log.js';
import type { RefuseReason } from '../src/healing/scorer.js';
import type { KnownLocator } from '../src/healing/types.js';
import { EPIC_FOR_LABEL, evidencePath, type TestOutcome } from '../src/wdio/allure-results.js';
import type { Scene } from './demo-scenes.js';

export interface SceneRun {
  /** Undefined when the run wrote no result for the scene's test (crash, wrong grep). */
  outcome: TestOutcome | undefined;
  events: HealEvent[];
  seconds: number;
}

export interface SceneContext {
  mutations: Mutation[];
  runs: SceneRun[];
  /** Scene 2: the locators the /heal agent appended for the refused element, with their commit. */
  agentLocators?: { element: string; line: string; commit: string }[];
  /** Scene 3: the report the /heal agent filed. */
  bugReport?: { path: string; title: string };
  /** Where an event's evidence PNG can be opened. Default: reports/<build>/evidence/… (wiped by the next run). */
  evidence?: (e: HealEvent, kind: 'healed' | 'refused') => string;
}

export const REASON_TEXT: Record<RefuseReason, string> = {
  tie: 'too close to call',
  'below-threshold': 'not similar enough to be sure',
  'every-label-changed': 'every label it had changed',
  'different-row': 'it is in a different row',
  'no-candidate': 'nothing similar on screen',
  'new-locator-not-found': 'its new locator found nothing',
};

const ANSI = { bold: '\x1b[1m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };
type Style = keyof typeof ANSI;

/** "com.x:id/btnLetsShop" → "btnLetsShop"; long xpaths are cut. */
function short(l: KnownLocator | undefined): string {
  if (!l) return '?';
  const v = l.value.includes(':id/') ? l.value.slice(l.value.indexOf(':id/') + 4) : l.value;
  return v.length > 60 ? `${v.slice(0, 57)}…` : v;
}

const firstPerElement = (events: HealEvent[]) =>
  events.filter((e, i) => events.findIndex((o) => o.element === e.element && o.decision === e.decision) === i);

const rel = (file: string) => path.relative(REPO_ROOT, file).split(path.sep).join('/');

export function renderScene(scene: Scene, ctx: SceneContext, opts: { color?: boolean } = {}): { text: string; unexpected: boolean } {
  const c = (s: Style, t: string) => (opts.color ? `${ANSI[s]}${t}${ANSI.reset}` : t);
  const out: string[] = [];
  let unexpected = false;

  out.push('', c('bold', `━━━ Scene ${scene.n} · ${scene.title} ━━━`), c('dim', `    build ${scene.build} · test ${scene.test}`), '');

  // What changed: the mutations this scene is about (the build label is not a change to the app).
  out.push(c('bold', '  What changed in the app'));
  const shown = ctx.mutations.filter((m) => m.op !== 'add-label' && 'from' in m && scene.shows.includes(String(m.from)));
  for (const m of shown) {
    const change = 'from' in m && 'to' in m ? `${m.from} → ${m.to}` : m.op;
    out.push(`    ${c('cyan', change.padEnd(36))} ${c('dim', m.note)}`);
  }
  if (shown.length === 0) out.push(c('dim', '    (no listed change)'));

  const decisions = (run: SceneRun): string[] => {
    const lines: string[] = [];
    const events = firstPerElement(run.events);
    const inFocus = (e: HealEvent) => scene.focus.length === 0 || scene.focus.includes(e.element);
    for (const e of events) {
      if (e.decision === 'healed' && !inFocus(e)) continue;
      if (e.decision === 'healed') {
        const next = e.candidates?.[1]?.score;
        lines.push(
          `    ${c('green', 'healed ')}  ${e.element.padEnd(22)} ${short(e.oldLocators[0])} → ${short(e.newLocator)}` +
            `   score ${(e.score ?? 0).toFixed(2)}${next === undefined ? '' : ` · next best ${next.toFixed(2)}`}`,
        );
      } else {
        const [best, second] = e.candidates ?? [];
        const scores = best ? `best ${best.score.toFixed(3)}${second ? ` vs ${second.score.toFixed(3)}` : ''}` : 'no candidate';
        const why = e.reason ? `${REASON_TEXT[e.reason]} (${e.reason})` : e.decision;
        lines.push(`    ${c('red', 'refused')}  ${e.element.padEnd(22)} ${scores} — ${why}`);
        if (best) lines.push(c('dim', `             candidates: ${[best, second].filter(Boolean).map((x) => `${short(x!.locator)} ${x!.score.toFixed(3)}`).join(', ')}`));
      }
      const kind = e.decision === 'healed' ? 'healed' : 'refused';
      lines.push(c('dim', `             evidence: ${ctx.evidence ? ctx.evidence(e, kind) : rel(evidencePath(e.build, e.test, e.element, kind))}`));
    }
    // A focus element with no decision was found by a known locator (run B: the agent's).
    for (const name of scene.focus.filter((f) => !events.some((e) => e.element === f))) {
      lines.push(`    ${c('green', 'found  ')}  ${name.padEnd(22)} by a known locator — no healing needed`);
    }
    const others = events.filter((e) => e.decision === 'healed' && !inFocus(e)).map((e) => e.element);
    if (others.length) lines.push(c('dim', `    also healed: ${others.join(', ')} (renamed form fields, as in scene 1)`));
    if (events.length === 0 && scene.focus.length === 0) lines.push(c('dim', '    nothing to heal: every element was found by a known locator'));
    if (run.outcome?.failure) lines.push(`    failure: ${run.outcome.failure}`);
    return lines;
  };

  const verdict = (run: SceneRun, expected: string): string => {
    const got = run.outcome?.label;
    const name = got ? EPIC_FOR_LABEL[got] : 'no result';
    if (got !== expected) {
      unexpected = true;
      return `  ${c('yellow', `⚠ UNEXPECTED: expected ${EPIC_FOR_LABEL[expected as keyof typeof EPIC_FOR_LABEL] ?? expected}, got ${name}`)} (${run.seconds} s)`;
    }
    const ok = got === 'passed' || got === 'passed-healed';
    return `  ${c(ok ? 'green' : 'red', `${ok ? '✔' : '✖'} ${name}`)} in ${run.seconds} s`;
  };

  if (scene.replayWithoutAgent) {
    const [a, b] = ctx.runs;
    out.push('', c('bold', "  Run A — without the /heal agent's locators"));
    if (a) out.push(...decisions(a), verdict(a, scene.expect[0]!));
    out.push('', c('bold', "  The /heal agent's fix"));
    const fixes = ctx.agentLocators ?? [];
    for (const f of fixes) out.push(`    ${c('green', '+')} ${f.element}: ${f.line}`, c('dim', `      appended in commit ${f.commit} (locators are appended, never replaced)`));
    if (fixes.length === 0) out.push(c('dim', `    no agent locator yet — run /heal ${scene.build}`));
    out.push('', c('bold', '  Run B — with them'));
    if (b) out.push(...decisions(b), verdict(b, scene.expect[1]!));
  } else {
    const [run] = ctx.runs;
    out.push('', c('bold', '  What the framework decided'));
    if (run) out.push(...decisions(run), verdict(run, scene.expect[0]!));
  }

  if (scene.n === 3) {
    out.push('', c('bold', "  The /heal agent's bug report"));
    if (ctx.bugReport) out.push(`    ${ctx.bugReport.title}`, c('dim', `    ${ctx.bugReport.path}`));
    else out.push(c('dim', `    no bug report yet — run /heal ${scene.build}`));
  }

  return { text: out.join('\n'), unexpected };
}

export interface PreflightIo {
  adbDevices: () => string;
  apkExists: (file: string) => boolean;
  /** True when something already listens on Appium's port (a leftover from an interrupted run). */
  appiumPortInUse?: () => boolean;
}

/** Files a wdio run writes for a build; removed before each demo run so a run that never starts cannot show stale results. */
export function runOutputs(build: AppBuild): string[] {
  const dir = path.join(REPO_ROOT, 'reports', build);
  return [path.join(dir, 'results.json'), path.join(dir, 'heal-report.json'), path.join(dir, 'evidence')];
}

/** Why a wdio run produced nothing to read (it never started, or was killed), else null. Test failures exit 1 and are not this. */
export function runFailure(r: { error?: Error; status: number | null; signal: string | null }): string | null {
  if (r.error) return `wdio did not start: ${r.error.message}`;
  if (r.status === null) return `wdio was stopped by ${r.signal ?? 'a signal'}`;
  return null;
}

/** An error message when the demo cannot run (no device, no APK), else null. Fails in seconds, not after an Appium timeout. */
export function preflight(build: AppBuild, io: PreflightIo): string | null {
  let devices: string;
  try {
    devices = io.adbDevices();
  } catch (e) {
    return `adb is not available (${e instanceof Error ? e.message : String(e)}). Install Android platform-tools and start the emulator.`;
  }
  if (!/^\S+\tdevice$/m.test(devices)) return 'No Android device is ready (adb devices lists none). Start the Medium_Phone emulator first.';
  let apk: string;
  try {
    apk = appPath(build);
  } catch {
    apk = path.join(REPO_ROOT, build === 'v1' ? 'apps/General-Store.apk' : `builds/general-store-${build}.apk`);
  }
  if (!io.apkExists(apk)) return `${rel(apk)} is missing. Run \`npm run builds\` first.`;
  if (io.appiumPortInUse?.()) {
    return 'Appium is already running on port 4723 (left over from an interrupted run). Stop it: `lsof -ti tcp:4723 | xargs kill`';
  }
  return null;
}
