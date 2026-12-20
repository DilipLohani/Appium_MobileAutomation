/**
 * npm run demo — three short, real scenes (heal · refuse and ask the agent · refuse a bug).
 * Each scene runs one test on one build through wdio, then prints what changed, what the framework
 * decided and why, read from that run's results.json and heal-report.json. Exit 1 if any scene
 * does not go as expected. The whole suite on every build: npm run demo:full.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { MutationSpec } from '../drift/apply.js';
import { REPO_ROOT, type AppBuild } from '../src/config/index.js';
import { healReportPath, type HealEvent } from '../src/healing/heal-log.js';
import { evidencePath, testId } from '../src/wdio/allure-results.js';
import { readOutcomes, reportsDir } from '../src/wdio/hooks.js';
import { preflight, renderScene, runFailure, runOutputs, type SceneContext, type SceneRun } from './demo-narrate.js';
import { SCENES, grepFor, type Scene } from './demo-scenes.js';

const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const dim = (t: string) => (color ? `\x1b[2m${t}\x1b[0m` : t);
const demoDir = path.join(REPO_ROOT, 'reports', 'demo');
// Ctrl+C reaches wdio too (same process group). Staying alive lets wdio's own shutdown stop Appium,
// instead of leaving it on port 4723 for the next run.
let interrupted = false;
process.on('SIGINT', () => {
  interrupted = true;
});
const rel = (file: string) => path.relative(REPO_ROOT, file).split(path.sep).join('/');

function readEvents(build: AppBuild, test: string): HealEvent[] {
  const file = healReportPath(build);
  if (!existsSync(file)) return [];
  const { events } = JSON.parse(readFileSync(file, 'utf8')) as { events: HealEvent[] };
  return events.filter((e) => testId(e.test) === test);
}

/** Copy of a run's evidence that the next run's clean-up will not delete. */
function keepEvidence(scene: Scene, runIndex: number): string {
  const from = path.join(reportsDir(scene.build), 'evidence');
  const to = path.join(demoDir, `scene-${scene.n}${scene.replayWithoutAgent ? `-run-${'AB'[runIndex]}` : ''}`);
  if (existsSync(from)) cpSync(from, to, { recursive: true });
  return to;
}

function runScene(scene: Scene, skipAgentLocators: boolean, runIndex: number): SceneRun & { evidenceDir: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, APP_BUILD: scene.build, RETRIES: '0', TAGS: grepFor(scene.test) };
  delete env.DEMO_SKIP_AGENT_LOCATORS;
  if (skipAgentLocators) env.DEMO_SKIP_AGENT_LOCATORS = '1';
  console.log(dim(`  ▶ running ${scene.test} on ${scene.build}${skipAgentLocators ? " without the /heal agent's locators" : ''}…`));
  for (const file of runOutputs(scene.build)) rmSync(file, { recursive: true, force: true });
  const started = Date.now();
  const r = spawnSync('npx', ['wdio', 'run', 'wdio.conf.ts'], { cwd: REPO_ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const seconds = Math.round((Date.now() - started) / 1000);
  const log = path.join(demoDir, `scene-${scene.n}-run-${runIndex + 1}.log`);
  writeFileSync(log, `${r.stdout ?? ''}\n${r.stderr ?? ''}`);
  for (const line of (r.stdout ?? '').split('\n').filter((l) => /[✓✖]/.test(l))) console.log(dim(`    ${line.replace(/^\[[^\]]*\]\s*/, '').trim()}`));
  if (interrupted) {
    console.error('\n✖ Demo interrupted.');
    process.exit(130);
  }
  const failure = runFailure(r);
  if (failure) console.log(dim(`    (${failure} — wdio log: ${rel(log)})`));
  // Read now: the next run on this build wipes reports/<build>.
  const outcome = readOutcomes(scene.build).find((o) => o.test === scene.test);
  if (!outcome) console.log(dim(`    (no result written — wdio log: ${rel(log)})`));
  return { outcome, events: readEvents(scene.build, scene.test), seconds, evidenceDir: keepEvidence(scene, runIndex) };
}

/** The /heal agent's locators for the elements run A refused: page-object lines marked addedFor this build. */
function agentLocators(build: AppBuild, refused: HealEvent[]): SceneContext['agentLocators'] {
  const pagesDir = path.join(REPO_ROOT, 'src', 'pages');
  const lines = readdirSync(pagesDir)
    .filter((f) => f.endsWith('.page.ts'))
    .flatMap((f) => readFileSync(path.join(pagesDir, f), 'utf8').split('\n'))
    .filter((l) => l.includes(`addedFor: '${build}'`));
  return refused.flatMap((e) => {
    const best = e.candidates?.[0]?.locator.value ?? '';
    const shortId = best.includes(':id/') ? best.slice(best.indexOf(':id/') + 4) : best;
    const line = shortId ? lines.find((l) => l.includes(`'${shortId}'`) || l.includes(`"${shortId}"`)) : undefined;
    if (!line) return [];
    const commit = execFileSync('git', ['log', '-1', '--format=%h', '-S', shortId, '--', 'src/pages'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    return [{ element: e.element, line: line.trim().replace(/,$/, ''), commit: commit || '(uncommitted)' }];
  });
}

function bugReport(scene: Scene): SceneContext['bugReport'] {
  const file = path.join(REPO_ROOT, 'reports', 'bugs', `${scene.build}-${scene.test.split(' ')[0]}.md`);
  if (!existsSync(file)) return undefined;
  const title = readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith('# '))?.slice(2).trim() ?? '';
  return { path: rel(file), title };
}

function main(): number {
  for (const build of new Set(SCENES.map((s) => s.build))) {
    const error = preflight(build, {
      adbDevices: () => execFileSync('adb', ['devices'], { encoding: 'utf8', timeout: 10_000 }),
      apkExists: existsSync,
      appiumPortInUse: () => {
        try {
          execFileSync('lsof', ['-ti', 'tcp:4723', '-sTCP:LISTEN'], { encoding: 'utf8', timeout: 5_000 });
          return true; // lsof exits 0 only when something listens
        } catch {
          return false;
        }
      },
    });
    if (error) {
      console.error(`✖ Cannot run the demo: ${error}`);
      return 1;
    }
  }
  rmSync(demoDir, { recursive: true, force: true });
  mkdirSync(demoDir, { recursive: true });

  console.log('\nSelf-healing mobile tests — three real runs on the emulator. Every number below comes from the run you are watching.');
  const started = Date.now();
  const results: { scene: Scene; unexpected: boolean; seconds: number }[] = [];
  for (const scene of SCENES) {
    console.log(`\n${color ? '\x1b[1m' : ''}Scene ${scene.n}/${SCENES.length} · ${scene.title}${color ? '\x1b[0m' : ''}`);
    const spec = JSON.parse(readFileSync(path.join(REPO_ROOT, 'drift', 'mutations', `${scene.build}.json`), 'utf8')) as MutationSpec;
    const runs = (scene.replayWithoutAgent ? [true, false] : [false]).map((skip, i) => runScene(scene, skip, i));
    const ctx: SceneContext = {
      mutations: spec.mutations,
      runs,
      evidence: (e, kind) => {
        const run = runs.find((r) => r.events.includes(e));
        const file = path.basename(evidencePath(e.build, e.test, e.element, kind));
        return run ? rel(path.join(run.evidenceDir, file)) : file;
      },
    };
    if (scene.replayWithoutAgent) ctx.agentLocators = agentLocators(scene.build, (runs[0]?.events ?? []).filter((e) => e.decision !== 'healed'));
    if (scene.n === 3) ctx.bugReport = bugReport(scene);
    const { text, unexpected } = renderScene(scene, ctx, { color });
    console.log(text);
    results.push({ scene, unexpected, seconds: runs.reduce((s, r) => s + r.seconds, 0) });
  }

  const total = Math.round((Date.now() - started) / 1000);
  const bad = results.filter((r) => r.unexpected);
  console.log(`\n${bad.length === 0 ? '✔' : '✖'} ${results.length - bad.length}/${results.length} scenes as expected · ${results.map((r) => `scene ${r.scene.n} ${r.seconds} s`).join(' · ')} · total ${total} s`);
  console.log(dim('Evidence: reports/demo/ · wdio logs: reports/demo/scene-*.log · Allure: npm run allure -- <build>'));
  return bad.length === 0 ? 0 : 1;
}

process.exit(main());
