import { attributeSimilarity } from '../../src/healing/similarity.js';
import { decide, rankCandidates, scoreNode } from '../../src/healing/scorer.js';
import { loadHealingConfig } from '../../src/healing/types.js';
import { PKG, fp, handmade, node } from './helpers/nodes.js';

const { weights, thresholds } = loadHealingConfig();
const nodes = handmade('form.xml');
const shop = nodes.find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
const shopFp = fp(shop, 'form.shopButton');
const replace = (target: typeof shop, changed: Partial<typeof shop>) =>
  nodes.map((n) => (n === target ? { ...n, ...changed } : n));

describe('scoring and heal decision', () => {
  it('scores an identical node ~1 and heals', () => {
    const ranked = rankCandidates(shopFp, nodes, weights);
    expect(ranked[0]!.node).toBe(shop);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(0.99);
    expect(decide(ranked, thresholds).kind).toBe('healed');
  });

  it('heals a renamed resource id when everything else matches', () => {
    const drifted = replace(shop, { resourceId: `${PKG}btnStartShopping` });
    const ranked = rankCandidates(shopFp, drifted, weights);
    expect(ranked[0]!.node.resourceId).toBe(`${PKG}btnStartShopping`);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(0.8);
    expect(decide(ranked, thresholds).kind).toBe('healed');
  });

  it('refuses to guess (suspect) when id and text both changed', () => {
    const drifted = replace(shop, { resourceId: `${PKG}btnStartShopping`, text: 'Start Shopping' });
    const ranked = rankCandidates(shopFp, drifted, weights);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(0.55);
    expect(ranked[0]!.score).toBeLessThan(0.8);
    expect(decide(ranked, thresholds).kind).toBe('suspect');
  });

  it('treats empty-vs-empty attributes as no evidence', () => {
    const a = node({ text: '' });
    expect(attributeSimilarity('text', fp(a), node({ text: '' }))).toBeNull();
    expect(attributeSimilarity('text', fp(a), node({ text: 'Hello' }))).toBe(0);
  });

  it('gives zero score to blank views that only match on position/class', () => {
    const [blankA, blankB] = nodes.filter((n) => n.className === 'android.view.View');
    expect(scoreNode(fp(blankA!), blankB!, weights).score).toBe(0);
  });

  it('keeps the same item among repeated identical buttons', () => {
    const items = [0, 1, 2].map((i) =>
      node({
        className: 'android.widget.TextView',
        resourceId: `${PKG}productAddCart`,
        text: 'ADD TO CART',
        siblingTexts: ['ADD TO CART', 'ADD TO CART'],
        siblingIndex: i,
        bounds: { x1: 600, y1: 300 + i * 600, x2: 1000, y2: 400 + i * 600 },
        xpath: `/hierarchy/item[${i + 1}]`,
      }),
    );
    const target = fp(items[1]!);
    const ranked = rankCandidates(target, items.map((n) => ({ ...n, resourceId: `${PKG}addToBag` })), weights);
    expect(ranked[0]!.node.siblingIndex).toBe(1);
  });

  it('never heals on an exact tie between top candidates', () => {
    const twin = node({ resourceId: `${PKG}x`, text: 'Same', xpath: '/hierarchy/a[1]' });
    const ranked = rankCandidates(fp(twin), [twin, { ...twin, xpath: '/hierarchy/a[2]' }], weights);
    const decision = decide(ranked, thresholds);
    expect(decision.kind).toBe('suspect');
    if (decision.kind === 'suspect') expect(decision.top.length).toBeGreaterThanOrEqual(2);
  });

  it('returns not-found when nothing is similar', () => {
    const other = [node({ className: 'android.widget.ImageView', resourceId: `${PKG}logo`, bounds: { x1: 0, y1: 0, x2: 50, y2: 50 }, parentClass: 'android.widget.FrameLayout', siblingIndex: 3 })];
    expect(decide(rankCandidates(shopFp, other, weights), thresholds).kind).toBe('not-found');
  });
});
