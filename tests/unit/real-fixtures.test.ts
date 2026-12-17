import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { baselineTargets } from '../../benchmark/fixtures.js';
import { nodeForLocator, parsePageSource } from '../../src/healing/page-source.js';
import { decide, rankCandidates } from '../../src/healing/scorer.js';
import { loadFingerprints } from '../../src/healing/store.js';
import { loadHealingConfig } from '../../src/healing/types.js';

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

describe('real v2-drift fixtures', () => {
  const cfg = loadHealingConfig();
  const decideOn = (element: string, screen: string) => {
    const nodes = parsePageSource(readFileSync(path.join(fixtures('v2'), `${screen}.xml`), 'utf8'));
    return decide(rankCandidates(fingerprints[element]!, nodes, cfg.weights), cfg.thresholds);
  };
  const id = (name: string) => `com.androidsample.generalstore:id/${name}`;

  it.each([
    ['form.shopButton', 'form', 'btnStartShopping'],
    ['form.nameField', 'form', 'inputName'],
    ['form.femaleOption', 'form', 'optionFemale'],
    ['products.list', 'products', 'productGrid'],
    ['cart.terms', 'cart', 'linkTerms'],
    ['cart.proceedButton', 'cart', 'btnCheckout'],
  ])('heals %s on the %s screen to its renamed id %s', (element, screen, newId) => {
    const d = decideOn(element, screen);
    expect(d.kind).toBe('healed');
    expect(d.kind === 'healed' && d.best.node.resourceId).toBe(id(newId));
  });

  it('refuses the renamed cart button: the back button next to it looks too similar', () => {
    const d = decideOn('products.cartButton', 'products');
    expect(d.kind).toBe('suspect');
    expect(d.kind === 'suspect' && d.top[0]!.node.resourceId).toBe(id('toolbarCartButton'));
  });

  it('never heals add-to-cart (id and label both changed), whichever rows are visible', () => {
    const screens = readdirSync(fixtures('v2')).filter((f) => f.startsWith('products')).map((f) => f.replace('.xml', ''));
    const buttons = Object.keys(fingerprints).filter((e) => e.startsWith('products.addToCart['));
    expect(buttons.length).toBeGreaterThan(0);
    const healed = buttons.flatMap((b) => screens.filter((s) => decideOn(b, s).kind === 'healed').map((s) => `${b} on ${s}`));
    expect(healed).toEqual([]);
  });
});
