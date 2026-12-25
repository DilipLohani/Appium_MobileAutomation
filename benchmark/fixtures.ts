/**
 * Maps each learned fingerprint to the captured baseline screen (tests/fixtures/<build>/*.xml) where it
 * appears unchanged. Used by the benchmark (as mutation targets) and by the real-fixture unit tests.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parsePageSource } from '../src/healing/page-source.js';
import { decide, rankCandidates } from '../src/healing/scorer.js';
import { loadHealingConfig, type Fingerprint, type UiNode } from '../src/healing/types.js';

export interface Target {
  element: string;
  screen: string;
  xml: string;
  xpath: string;
}

/** The node is the element as it was learned (identity unchanged, same row context). */
function isLearnedNode(fp: Fingerprint, n: UiNode): boolean {
  return (
    n.className === fp.className &&
    n.resourceId === fp.resourceId &&
    n.contentDesc === fp.contentDesc &&
    (fp.volatileText || n.text === fp.text) &&
    n.siblingTexts.join('|') === fp.siblingTexts.join('|')
  );
}

export function baselineTargets(fingerprints: Record<string, Fingerprint>, fixtureDir: string): Target[] {
  const cfg = loadHealingConfig();
  const screens = readdirSync(fixtureDir)
    .filter((f) => f.endsWith('.xml'))
    .sort()
    .map((f) => {
      const xml = readFileSync(path.join(fixtureDir, f), 'utf8');
      return { screen: f.replace(/\.xml$/, ''), xml, nodes: parsePageSource(xml) };
    });
  return Object.entries(fingerprints).map(([element, fp]) => {
    for (const s of screens) {
      const d = decide(rankCandidates(fp, s.nodes, cfg.weights), cfg.thresholds);
      if (d.kind === 'healed' && isLearnedNode(fp, d.best.node)) return { element, screen: s.screen, xml: s.xml, xpath: d.best.node.xpath };
    }
    throw new Error(`Baseline fingerprint ${element} does not resolve to itself on any screen in ${fixtureDir}`);
  });
}
