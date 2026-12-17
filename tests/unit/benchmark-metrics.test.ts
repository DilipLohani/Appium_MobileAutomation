import { readFileSync } from 'node:fs';
import path from 'node:path';
import { evaluate, pickThresholds, sweep, type Metrics, type Mutant } from '../../benchmark/run-lib.js';
import { parsePageSource } from '../../src/healing/page-source.js';
import { loadHealingConfig } from '../../src/healing/types.js';
import { PKG, fp } from './helpers/nodes.js';

const xml = readFileSync(path.resolve(import.meta.dirname, '../fixtures/handmade/form.xml'), 'utf8');
const shop = parsePageSource(xml).find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
const fps = { 'form.shopButton': fp(shop, 'form.shopButton') };
const mutant = (id: string, x: string, truthXpath: string | null, ops: Mutant['ops']): Mutant => ({
  id, screen: 'form', element: 'form.shopButton', ops, xml: x, truthXpath,
});

describe('evaluate', () => {
  it('counts correct/wrong heals, refusals and misses and derives the rates', () => {
    const removed = xml.replace(/<android.widget.Button[^>]*btnLetsShop[^>]*\/>/, '');
    const decoy = xml.replace('id/btnLetsShop', 'id/btnOther'); // ground truth says: no correct match
    const hard = xml.replace('id/btnLetsShop', 'id/btnStartShopping').replace("text=\"Let's  Shop\"", 'text="Start Shopping"');
    const m = evaluate(
      [
        mutant('identical', xml, shop.xpath, ['move']),
        mutant('decoy', decoy, null, ['remove']),
        mutant('removed', removed, null, ['remove']),
        mutant('hard', hard, shop.xpath, ['rename-id', 'change-text']),
      ],
      fps,
      loadHealingConfig(),
    );
    expect(m).toMatchObject({ total: 4, correctHeal: 1, wrongHeal: 1, correctRefusal: 1, missedHeal: 1 });
    expect(m.precision).toBeCloseTo(0.5);
    expect(m.recall).toBeCloseTo(0.5);
    expect(m.falseHealRate).toBeCloseTo(0.25);
    expect(m.byOperator['rename-id']).toMatchObject({ total: 1, missedHeal: 1 });
  });
});

describe('pickThresholds', () => {
  const metrics = (recall: number, falseHealRate: number) => ({ recall, falseHealRate }) as Metrics;
  it('maximises recall subject to the false-heal cap', () => {
    const picked = pickThresholds(
      [
        { heal: 0.6, suspect: 0.5, metrics: metrics(0.95, 0.05) },
        { heal: 0.7, suspect: 0.55, metrics: metrics(0.9, 0.02) },
        { heal: 0.8, suspect: 0.55, metrics: metrics(0.8, 0.0) },
      ],
      0.02,
    );
    expect(picked.heal).toBe(0.7);
  });
  it('prefers the stricter threshold on equal recall', () => {
    const picked = pickThresholds(
      [
        { heal: 0.7, suspect: 0.55, metrics: metrics(0.9, 0.01) },
        { heal: 0.75, suspect: 0.55, metrics: metrics(0.9, 0.0) },
      ],
      0.02,
    );
    expect(picked.heal).toBe(0.75);
  });

  it('sweep reports suspect thresholds without floating-point noise', () => {
    const cfg = loadHealingConfig();
    const rows = sweep([], {}, { ...cfg, thresholds: { heal: 0.8, suspect: 0.55 } }, [0.6]);
    expect(rows[0]!.suspect).toBe(0.55);
  });
});
