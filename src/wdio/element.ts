import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import allureReporter from '@wdio/allure-reporter';
import { Status } from 'allure-js-commons';
import { getAppBuild } from '../config/index.js';
import { findHealable, type FinderContext } from '../healing/finder.js';
import { HealLog, type HealEvent } from '../healing/heal-log.js';
import { activeLocators } from '../healing/locators.js';
import { loadFingerprints } from '../healing/store.js';
import { loadHealingConfig, type KnownLocator, type UiNode } from '../healing/types.js';
import { AMBER, GREEN, RED, evidencePath, outlineBounds } from './allure-results.js';
import { wdioPort } from './driver-port.js';

const build = getAppBuild();
export const healLog = new HealLog(build);
const fingerprints = loadFingerprints();
const config = loadHealingConfig();
const learnedThisRun = new Set<string>();
let current: FinderContext | undefined;

/** Saves the boxed screenshot under reports/<build>/evidence/ and returns its bytes. */
function saveEvidence(e: HealEvent, kind: 'healed' | 'refused', png: string): Buffer {
  const bytes = Buffer.from(png, 'base64');
  const file = evidencePath(e.build, e.test, e.element, kind);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  return bytes;
}

async function reportHeal(e: HealEvent, png: string, node: UiNode): Promise<void> {
  allureReporter.startStep(`Healed ${e.element} → ${e.newLocator?.value} (score ${e.score?.toFixed(2)})`);
  allureReporter.addAttachment('heal-evidence.json', JSON.stringify(e, null, 2), 'application/json');
  allureReporter.addAttachment('healed-element.png', saveEvidence(e, 'healed', outlineBounds(png, node.bounds, 6, GREEN)), 'image/png');
  allureReporter.endStep(Status.PASSED);
}

/** Refusal evidence: the best candidate boxed in red, the others in amber (drawn first, so red stays on top). */
async function reportRefusal(e: HealEvent, png: string, nodes: UiNode[]): Promise<void> {
  let boxed = png;
  for (const n of nodes.slice(1).reverse()) boxed = outlineBounds(boxed, n.bounds, 6, AMBER);
  if (nodes[0]) boxed = outlineBounds(boxed, nodes[0].bounds, 6, RED);
  const best = e.candidates?.[0]?.score.toFixed(2) ?? '—';
  allureReporter.startStep(`Refused ${e.element} (${e.reason ?? e.decision}, best ${best})`);
  allureReporter.addAttachment('refusal-evidence.json', JSON.stringify(e, null, 2), 'application/json');
  allureReporter.addAttachment('refused-candidates.png', saveEvidence(e, 'refused', boxed), 'image/png');
  allureReporter.endStep(Status.FAILED);
}

export function startTest(title: string): void {
  current = { build, learn: process.env.LEARN === '1', test: title, config, fingerprints, log: healLog, learnedThisRun, onHeal: reportHeal, onRefuse: reportRefusal };
}

/** Declare a healable element: logical name + known locators (oldest first; new builds are appended). */
export function el(name: string, locators: KnownLocator[], opts: { volatileText?: boolean } = {}) {
  const spec = { name, locators, ...opts };
  return {
    spec,
    async get(opts?: { requireUsable?: boolean }): Promise<WebdriverIO.Element> {
      if (!current) throw new Error('el() used outside a test (startTest was not called)');
      const locators = activeLocators(spec.locators, build, process.env.DEMO_SKIP_AGENT_LOCATORS === '1');
      return findHealable(wdioPort, { ...spec, locators }, current, opts);
    },
  };
}
