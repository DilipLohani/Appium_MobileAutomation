/**
 * npm run demo:full — run the whole suite against v1, v2-drift and v3-bug and print the heal/bug summary.
 * Flags: --builds v1,v2-drift   --skip-run (only print from existing reports)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { APP_BUILDS, REPO_ROOT, type AppBuild } from '../src/config/index.js';
import { readOutcomes } from '../src/wdio/hooks.js';
import { renderSummary } from './demo-table.js';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const builds = (arg('builds')?.split(',') ?? [...APP_BUILDS]) as AppBuild[];
const skipRun = process.argv.includes('--skip-run');

if (!skipRun) {
  const missing = builds.filter((b) => b !== 'v1' && !existsSync(path.join(REPO_ROOT, 'builds', `general-store-${b}.apk`)));
  if (missing.length) execFileSync('bash', ['scripts/make-drift-builds.sh', ...missing], { cwd: REPO_ROOT, stdio: 'inherit' });

  for (const build of builds) {
    console.log(`\n▶ Running suite on ${build}`);
    // A failing suite is an expected outcome (v3-bug); the summary below is the verdict.
    spawnSync('npx', ['wdio', 'run', 'wdio.conf.ts'], { cwd: REPO_ROOT, stdio: 'inherit', env: { ...process.env, APP_BUILD: build } });
  }
}

console.log(`\n${renderSummary(builds.map((build) => ({ build, results: readOutcomes(build) })))}\n`);
console.log('Allure: npm run allure -- <build>   ·   heal details: reports/<build>/heal-report.json');
