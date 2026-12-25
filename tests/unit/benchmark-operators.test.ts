import { readFileSync } from 'node:fs';
import path from 'node:path';
import { applyOperator, generateMutants, mulberry32 } from '../../benchmark/operators.js';
import { parsePageSource } from '../../src/healing/page-source.js';
import { PKG } from './helpers/nodes.js';

const xml = readFileSync(path.resolve(import.meta.dirname, '../fixtures/handmade/form.xml'), 'utf8');
const nodes = parsePageSource(xml);
const shop = nodes.find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
const male = nodes.find((n) => n.text === 'Male')!;
const female = nodes.find((n) => n.text === 'Female')!;
const at = (x: string, xp: string | null) => parsePageSource(x).find((n) => n.xpath === xp);
const rng = () => mulberry32(7);

describe('applyOperator', () => {
  it('remove deletes the element and has no correct answer', () => {
    const r = applyOperator(xml, shop.xpath, 'remove', rng());
    expect(r.truthXpath).toBeNull();
    expect(parsePageSource(r.xml).some((n) => n.resourceId === shop.resourceId)).toBe(false);
  });

  it('rename-id changes only the id; truth stays on the same element', () => {
    const r = applyOperator(xml, shop.xpath, 'rename-id', rng());
    const t = at(r.xml, r.truthXpath)!;
    expect(t.resourceId).not.toBe(shop.resourceId);
    expect(t.resourceId.startsWith(PKG)).toBe(true);
    expect(t.text).toBe(shop.text);
  });

  it('change-text changes the visible text', () => {
    const r = applyOperator(xml, shop.xpath, 'change-text', rng());
    expect(at(r.xml, r.truthXpath)!.text).not.toBe(shop.text);
  });

  it('change-content-desc sets a new content-desc', () => {
    const r = applyOperator(xml, shop.xpath, 'change-content-desc', rng());
    expect(at(r.xml, r.truthXpath)!.contentDesc).not.toBe('');
  });

  it('change-class changes widget type and tag; truth follows', () => {
    const r = applyOperator(xml, shop.xpath, 'change-class', rng());
    const t = at(r.xml, r.truthXpath)!;
    expect(t.className).not.toBe('android.widget.Button');
    expect(t.resourceId).toBe(shop.resourceId);
  });

  it('wrap nests the element one level deeper and keeps its identity', () => {
    const r = applyOperator(xml, shop.xpath, 'wrap', rng());
    const t = at(r.xml, r.truthXpath)!;
    expect(r.truthXpath!.split('/').length).toBe(shop.xpath.split('/').length + 1);
    expect(t.resourceId).toBe(shop.resourceId);
    expect(t.parentClass).toBe('android.widget.FrameLayout');
  });

  it('move shifts the bounds', () => {
    const r = applyOperator(xml, shop.xpath, 'move', rng());
    expect(at(r.xml, r.truthXpath)!.bounds).not.toEqual(shop.bounds);
  });

  it('swap-sibling moves the identity to the sibling position; truth follows the identity', () => {
    const r = applyOperator(xml, male.xpath, 'swap-sibling', rng());
    expect(r.truthXpath).toBe(female.xpath);
    expect(at(r.xml, r.truthXpath)!.text).toBe('Male');
    expect(at(r.xml, male.xpath)!.text).toBe('Female');
  });
});

describe('generateMutants', () => {
  it('is reproducible for a seed and differs across seeds', () => {
    const a = generateMutants({ seed: 1, count: 20, maxOpsPerMutant: 2 });
    const b = generateMutants({ seed: 1, count: 20, maxOpsPerMutant: 2 });
    const c = generateMutants({ seed: 2, count: 20, maxOpsPerMutant: 2 });
    expect(a.map((m) => m.xml)).toEqual(b.map((m) => m.xml));
    expect(a.map((m) => m.ops.join())).not.toEqual(c.map((m) => m.ops.join()));
    expect(a).toHaveLength(20);
    expect(a.every((m) => m.ops.length >= 1 && m.ops.length <= 2)).toBe(true);
  });
});
