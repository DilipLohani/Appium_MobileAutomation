import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, type AppBuild } from '../config/index.js';
import type { Fingerprint, UiNode } from './types.js';

export const DEFAULT_FINGERPRINTS = path.join(REPO_ROOT, 'locators', 'fingerprints.json');

export class LearnOnNonBaselineError extends Error {
  constructor(build: AppBuild) {
    super(`Refusing to learn fingerprints on build "${build}". Baseline fingerprints may only be learned on v1.`);
    this.name = 'LearnOnNonBaselineError';
  }
}

export function loadFingerprints(file: string = DEFAULT_FINGERPRINTS): Record<string, Fingerprint> {
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, Fingerprint>;
}

/** `screen` (all nodes on the baseline screen) lets the fingerprint record whether the element is a repeated list item. */
export function fingerprintFromNode(
  name: string,
  node: UiNode,
  build: AppBuild,
  screen?: UiNode[],
  opts: { volatileText?: boolean } = {},
): Fingerprint {
  const { enabled: _e, displayed: _d, xpath: _x, ...rest } = node;
  const fp: Fingerprint = { name, ...rest, learnedFrom: build };
  if (opts.volatileText) {
    fp.text = '';
    fp.volatileText = true;
  }
  if (screen) {
    fp.repeated = screen.some(
      (n) => n.xpath !== node.xpath && n.className === node.className && n.resourceId === node.resourceId && n.text === node.text,
    );
  }
  return fp;
}

export function saveFingerprint(fp: Fingerprint, opts: { build: AppBuild; learn: boolean; path?: string }): void {
  if (opts.build !== 'v1') throw new LearnOnNonBaselineError(opts.build);
  if (!opts.learn) return;
  const file = opts.path ?? DEFAULT_FINGERPRINTS;
  const all = loadFingerprints(file);
  all[fp.name] = fp;
  const sorted = Object.fromEntries(Object.keys(all).sort().map((k) => [k, all[k]]));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}
