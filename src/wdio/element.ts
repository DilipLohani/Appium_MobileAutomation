import allureReporter from '@wdio/allure-reporter';
import { Status } from 'allure-js-commons';
import { getAppBuild } from '../config/index.js';
import { findHealable, type FinderContext } from '../healing/finder.js';
import { HealLog, type HealEvent } from '../healing/heal-log.js';
import { loadFingerprints } from '../healing/store.js';
import { loadHealingConfig, type KnownLocator, type UiNode } from '../healing/types.js';
import { outlineBounds } from './allure-results.js';
import { wdioPort } from './driver-port.js';

const build = getAppBuild();
export const healLog = new HealLog(build);
const fingerprints = loadFingerprints();
const config = loadHealingConfig();
const learnedThisRun = new Set<string>();
let current: FinderContext | undefined;

async function reportHeal(e: HealEvent, png: string, node: UiNode): Promise<void> {
  allureReporter.startStep(`Healed ${e.element} → ${e.newLocator?.value} (score ${e.score?.toFixed(2)})`);
  allureReporter.addAttachment('heal-evidence.json', JSON.stringify(e, null, 2), 'application/json');
  allureReporter.addAttachment('healed-element.png', Buffer.from(outlineBounds(png, node.bounds), 'base64'), 'image/png');
  allureReporter.endStep(Status.PASSED);
}

export function startTest(title: string): void {
  current = { build, learn: process.env.LEARN === '1', test: title, config, fingerprints, log: healLog, learnedThisRun, onHeal: reportHeal };
}

/** Declare a healable element: logical name + known locators (oldest first; new builds are appended). */
export function el(name: string, locators: KnownLocator[], opts: { volatileText?: boolean } = {}) {
  const spec = { name, locators, ...opts };
  return {
    spec,
    async get(opts?: { requireUsable?: boolean }): Promise<WebdriverIO.Element> {
      if (!current) throw new Error('el() used outside a test (startTest was not called)');
      return findHealable(wdioPort, spec, current, opts);
    },
  };
}
