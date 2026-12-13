import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { baselineTargets } from '../../benchmark/fixtures.js';
import { nodeForLocator, parsePageSource } from '../../src/healing/page-source.js';
import { loadFingerprints } from '../../src/healing/store.js';

const fixtures = (build: string) => path.resolve(import.meta.dirname, `../fixtures/${build}`);
const fingerprints = loadFingerprints();

describe('real v1 fixtures', () => {
  const targets = baselineTargets(fingerprints, fixtures('v1'));

  it('every learned element resolves to itself on one of the captured v1 screens', () => {
    expect(Object.keys(fingerprints).length).toBeGreaterThanOrEqual(15);
    expect(targets.map((t) => t.element).sort()).toEqual(Object.keys(fingerprints).sort());
  });

  it('finds list-row buttons on the screen where their row is visible', () => {
    const deep = targets.find((t) => t.element === 'products.addToCart[Nike SFB Jungle]');
    expect(deep?.screen).toMatch(/^products-scroll-\d+$/);
  });

  it('nodeForLocator resolves id locators on the real screens', () => {
    const nodes = parsePageSource(readFileSync(path.join(fixtures('v1'), 'form.xml'), 'utf8'));
    expect(nodeForLocator({ using: 'id', value: 'com.androidsample.generalstore:id/btnLetsShop' }, nodes)?.text).toBe("Let's  Shop");
  });
});
