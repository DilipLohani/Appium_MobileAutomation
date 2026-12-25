import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import allureReporter from '@wdio/allure-reporter';
import { REPO_ROOT, type AppBuild } from '../config/index.js';
import { classifyError, labelResult } from '../healing/labels.js';
import { AttemptTracker, annotateAllureResults, countHeals, failureLine, testId, writeCategories, type TestOutcome } from './allure-results.js';

export const APP_PACKAGE = 'com.androidsample.generalstore';
export const reportsDir = (build: AppBuild) => path.join(REPO_ROOT, 'reports', build);
export const allureResultsDir = (build: AppBuild) => path.join(reportsDir(build), 'allure-results');
export const resultsFile = (build: AppBuild) => path.join(reportsDir(build), 'results.json');

export function readOutcomes(build: AppBuild): TestOutcome[] {
  const f = resultsFile(build);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as TestOutcome[]) : [];
}

function upsertOutcome(build: AppBuild, o: TestOutcome): void {
  const all = readOutcomes(build).filter((x) => x.test !== o.test);
  mkdirSync(reportsDir(build), { recursive: true });
  writeFileSync(resultsFile(build), `${JSON.stringify([...all, o].sort((a, b) => a.test.localeCompare(b.test)), null, 2)}\n`);
}

/** Launcher: start every run from a clean report folder and a clean app install
 *  (drift builds are signed with a different key than the original APK). */
export function prepare(build: AppBuild): void {
  rmSync(reportsDir(build), { recursive: true, force: true });
  mkdirSync(allureResultsDir(build), { recursive: true });
  try {
    execFileSync('adb', ['uninstall', APP_PACKAGE], { stdio: 'ignore' });
  } catch {
    /* not installed */
  }
}

const attempts = new AttemptTracker();

/** Worker: label the finished test, attach evidence, record the outcome. */
export async function recordTest(
  build: AppBuild,
  title: string,
  result: { passed: boolean; error?: unknown },
  heals: import('../healing/heal-log.js').HealEvent[],
): Promise<void> {
  const failure = result.passed ? undefined : classifyError(result.error);
  const label = labelResult({ passed: result.passed, attempts: attempts.next(testId(title)), heals, failure });
  if (!result.passed) {
    allureReporter.addAttachment('failure-screen.png', Buffer.from(await browser.takeScreenshot(), 'base64'), 'image/png');
    if (heals.length) allureReporter.addAttachment('heal-events.json', JSON.stringify(heals, null, 2), 'application/json');
  }
  const line = result.passed ? undefined : failureLine(result.error);
  upsertOutcome(build, { test: testId(title), label, heals: countHeals(heals), ...(line && { failure: line }) });
}

/** Launcher: Allure categories + per-test heal labels. */
export function complete(build: AppBuild): void {
  writeCategories(allureResultsDir(build));
  annotateAllureResults(allureResultsDir(build), build, readOutcomes(build));
}
