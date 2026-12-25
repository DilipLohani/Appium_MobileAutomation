/**
 * Generate (and open) the Allure report for a build.
 *   npm run allure                 → APP_BUILD (default v1), opens the report
 *   npm run allure -- v2-drift --no-open
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { APP_BUILDS, getAppBuild, type AppBuild } from '../src/config/index.js';
import { allureResultsDir, reportsDir } from '../src/wdio/hooks.js';

const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const build: AppBuild = arg && (APP_BUILDS as readonly string[]).includes(arg) ? (arg as AppBuild) : getAppBuild();
const out = path.join(reportsDir(build), 'allure-report');
execFileSync('npx', ['allure', 'generate', allureResultsDir(build), '-o', out, '--clean'], { stdio: 'inherit' });
if (!process.argv.includes('--no-open')) execFileSync('npx', ['allure', 'open', out], { stdio: 'inherit' });
