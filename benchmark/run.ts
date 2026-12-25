/**
 * Healing benchmark (offline, no device).
 *   npm run bench -- [--seed 42] [--holdout-seed 7] [--count 3000] [--max-ops 2] [--sweep] [--write-config] [--gate]
 *
 * --holdout-seed  a second, independent sample reported with the same thresholds (shows they are not tuned to one sample)
 * --sweep         try heal thresholds 0.60..0.95, pick the best one under the false-heal cap, and save a history file
 * --write-config  write the picked thresholds to config/healing.json (with the history file that justified them)
 * --gate          exit 1 if the false-heal rate with the current config is above the cap (CI)
 */
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../src/config/index.js';
import { loadFingerprints } from '../src/healing/store.js';
import { loadHealingConfig } from '../src/healing/types.js';
import { OPERATORS, generateMutants } from './operators.js';
import { evaluate, pickThresholds, sweep, type Metrics } from './run-lib.js';

export const FALSE_HEAL_CAP = 0.02;

const flag = (name: string) => process.argv.includes(`--${name}`);
const num = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
};
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const seed = num('seed', 42);
const holdoutSeed = num('holdout-seed', 7);
const count = num('count', 3000);
const maxOps = num('max-ops', 2) === 1 ? 1 : 2;
const fingerprints = loadFingerprints();
const config = loadHealingConfig();
const mutants = generateMutants({ seed, count, maxOpsPerMutant: maxOps });

function printMetrics(title: string, m: Metrics) {
  console.log(`\n${title}`);
  console.log(
    `Mutations: ${m.total}   Healed correctly: ${m.correctHeal}   Wrong heal: ${m.wrongHeal}   Refused (correct): ${m.correctRefusal}   Missed: ${m.missedHeal}`,
  );
  console.log(`Heal precision ${pct(m.precision)}   Recall ${pct(m.recall)}   False-heal rate ${pct(m.falseHealRate)}\n`);
  console.log('operator              n   correct  wrong  refused  missed');
  for (const op of OPERATORS) {
    const c = m.byOperator[op];
    console.log(
      `${op.padEnd(20)}${String(c.total).padStart(3)}${String(c.correctHeal).padStart(10)}${String(c.wrongHeal).padStart(7)}${String(c.correctRefusal).padStart(9)}${String(c.missedHeal).padStart(8)}`,
    );
  }
}

const current = evaluate(mutants, fingerprints, config);
printMetrics(`Current thresholds heal ≥ ${config.thresholds.heal}, suspect ≥ ${config.thresholds.suspect} (seed ${seed})`, current);

let picked: ReturnType<typeof pickThresholds> | undefined;
let sweepRows: ReturnType<typeof sweep> = [];
if (flag('sweep')) {
  const grid = Array.from({ length: 15 }, (_, i) => Math.round((0.6 + i * 0.025) * 1000) / 1000);
  sweepRows = sweep(mutants, fingerprints, config, grid);
  console.log('\nheal    precision  recall  false-heal');
  for (const r of sweepRows) {
    console.log(`${r.heal.toFixed(3)}   ${pct(r.metrics.precision).padStart(8)} ${pct(r.metrics.recall).padStart(7)} ${pct(r.metrics.falseHealRate).padStart(10)}`);
  }
  picked = pickThresholds(sweepRows, FALSE_HEAL_CAP);
  console.log(`\nPicked heal ≥ ${picked.heal} (suspect ≥ ${picked.suspect}): recall ${pct(picked.metrics.recall)}, false-heal ${pct(picked.metrics.falseHealRate)}`);
}

const finalConfig = picked && flag('write-config') ? { ...config, thresholds: { heal: picked.heal, suspect: picked.suspect } } : config;
const holdout = evaluate(generateMutants({ seed: holdoutSeed, count, maxOpsPerMutant: maxOps }), fingerprints, finalConfig);
console.log(
  `\nHeld-out seed ${holdoutSeed} at heal ≥ ${finalConfig.thresholds.heal}: precision ${pct(holdout.precision)}, recall ${pct(holdout.recall)}, false-heal ${pct(holdout.falseHealRate)}`,
);

let sha = 'nogit';
try {
  sha = execSync('git rev-parse --short HEAD', { cwd: REPO_ROOT }).toString().trim();
} catch {
  /* not a git checkout */
}
const date = new Date().toISOString().slice(0, 10);
const historyFile = path.join(REPO_ROOT, 'benchmark', 'history', `${date}-${sha}-seed${seed}.json`);
// Only a sweep is kept: a plain or --gate run must not overwrite the evidence behind the committed thresholds.
if (flag('sweep')) {
  mkdirSync(path.dirname(historyFile), { recursive: true });
  writeFileSync(
    historyFile,
    `${JSON.stringify(
      {
        date,
        commit: sha,
        seed,
        count,
        maxOpsPerMutant: maxOps,
        falseHealCap: FALSE_HEAL_CAP,
        thresholds: config.thresholds,
        metrics: current,
        sweep: sweepRows.map((r) => ({ heal: r.heal, precision: r.metrics.precision, recall: r.metrics.recall, falseHealRate: r.metrics.falseHealRate })),
        picked: picked && { heal: picked.heal, suspect: picked.suspect, recall: picked.metrics.recall, falseHealRate: picked.metrics.falseHealRate },
        holdout: { seed: holdoutSeed, thresholds: finalConfig.thresholds, precision: holdout.precision, recall: holdout.recall, falseHealRate: holdout.falseHealRate },
      },
      null,
      2,
    )}\n`,
  );
  console.log(`\nHistory: ${path.relative(REPO_ROOT, historyFile)}`);
}

if (flag('write-config') && picked) {
  const next = { ...config, thresholds: { heal: picked.heal, suspect: picked.suspect }, calibratedBy: path.relative(REPO_ROOT, historyFile) };
  writeFileSync(path.join(REPO_ROOT, 'config', 'healing.json'), `${JSON.stringify(next, null, 2)}\n`);
  console.log(`config/healing.json updated: heal ≥ ${picked.heal}, suspect ≥ ${picked.suspect}`);
}

if (flag('gate') && current.falseHealRate > FALSE_HEAL_CAP) {
  console.error(`\n✖ False-heal rate ${pct(current.falseHealRate)} is above the ${pct(FALSE_HEAL_CAP)} cap`);
  process.exit(1);
}
