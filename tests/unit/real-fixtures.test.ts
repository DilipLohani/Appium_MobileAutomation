import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { nodeForLocator, parsePageSource } from '../../src/healing/page-source.js';
import { decide, rankCandidates } from '../../src/healing/scorer.js';
import { loadFingerprints } from '../../src/healing/store.js';
import { loadHealingConfig } from '../../src/healing/types.js';

const { weights, thresholds } = loadHealingConfig();
const fingerprints = loadFingerprints();
const screenOf = (name: string) => name.split('.')[0]!;
const xml = (build: string, screen: string) =>
  readFileSync(path.resolve(import.meta.dirname, `../fixtures/${build}/${screen}.xml`), 'utf8');

// Elements captured on a screen that is not one of the fixtures (the terms dialog).
const NOT_ON_FIXTURE_SCREENS = new Set(['cart.termsClose']);
const names = Object.keys(fingerprints).filter((n) => !NOT_ON_FIXTURE_SCREENS.has(n));

describe('real v1 fixtures', () => {
  it('has fingerprints for the suite', () => {
    expect(names.length).toBeGreaterThanOrEqual(12);
  });

  it.each(names)('%s heals back to its own node on the v1 screen', (name) => {
    const fp = fingerprints[name]!;
    const nodes = parsePageSource(xml('v1', screenOf(name)));
    const decision = decide(rankCandidates(fp, nodes, weights), thresholds);
    expect(decision.kind).toBe('healed');
    if (decision.kind !== 'healed') return;
    expect(decision.best.node.className).toBe(fp.className);
    expect(decision.best.node.resourceId).toBe(fp.resourceId);
    if (fp.resourceId === '') expect(decision.best.node.text).toBe(fp.text);
  });

  it('keeps the two ADD TO CART items apart', () => {
    const nodes = parsePageSource(xml('v1', 'products'));
    for (const i of [0, 1]) {
      const fp = fingerprints[`products.addToCart[${i}]`]!;
      const decision = decide(rankCandidates(fp, nodes, weights), thresholds);
      expect(decision.kind).toBe('healed');
      if (decision.kind === 'healed') expect(decision.best.node.siblingTexts).toEqual(fp.siblingTexts);
    }
  });

  it('nodeForLocator resolves id locators on the real screens', () => {
    const nodes = parsePageSource(xml('v1', 'form'));
    expect(nodeForLocator({ using: 'id', value: 'com.androidsample.generalstore:id/btnLetsShop' }, nodes)?.text).toBe("Let's  Shop");
  });
});
