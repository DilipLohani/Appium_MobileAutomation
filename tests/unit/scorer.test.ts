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

  it('refuses even a high score when every label the element had has changed', () => {
    const drifted = replace(shop, { resourceId: `${PKG}btnLetsShop2`, text: "Let's Shop now" });
    const ranked = rankCandidates(shopFp, drifted, weights);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(0.8);
    expect(decide(ranked, { heal: 0.6, suspect: 0.5 }).kind).toBe('suspect');
  });

  it('still heals a renamed element whose id was its only label', () => {
    const list = node({ className: 'android.widget.ListView', resourceId: `${PKG}productList` });
    const ranked = rankCandidates(fp(list), [{ ...list, resourceId: `${PKG}productGrid` }], weights);
    expect(decide(ranked, { heal: 0.6, suspect: 0.5 }).kind).toBe('healed');
  });

  it('treats empty-vs-empty attributes as no evidence', () => {
    const a = node({ text: '' });
    expect(attributeSimilarity('text', fp(a), node({ text: '' }))).toBeNull();
    expect(attributeSimilarity('text', fp(a), node({ text: 'Hello' }))).toBe(0);
  });

  it('treats a newly added content-desc or id as no evidence, but a removed one as a mismatch', () => {
    const plain = fp(node({ text: 'Buy' }));
    expect(attributeSimilarity('contentDesc', plain, node({ text: 'Buy', contentDesc: 'Buy now' }))).toBeNull();
    expect(attributeSimilarity('resourceId', plain, node({ text: 'Buy', resourceId: `${PKG}buy` }))).toBeNull();
    const labelled = fp(node({ text: 'Buy', contentDesc: 'Buy now' }));
    expect(attributeSimilarity('contentDesc', labelled, node({ text: 'Buy' }))).toBe(0);
  });

  it('never heals a repeated list item to a row whose context differs', () => {
    const row = (i: number, price: string) =>
      node({
        resourceId: `${PKG}productAddCart`,
        text: 'ADD TO CART',
        siblingTexts: [price],
        siblingIndex: 1,
        bounds: { x1: 600, y1: 300 + i * 600, x2: 1000, y2: 400 + i * 600 },
        xpath: `/hierarchy/row[${i + 1}]/item[2]`,
      });
    const target = { ...fp(row(0, '$160.97')), repeated: true };
    // The target row is gone; only the neighbour (different price) remains.
    const decision = decide(rankCandidates(target, [row(1, '$120.0')], weights), thresholds);
    expect(decision.kind).not.toBe('healed');
    // Same row, still there with its own price → heals.
    expect(decide(rankCandidates(target, [row(0, '$160.97'), row(1, '$120.0')], weights), thresholds).kind).toBe('healed');
  });

  it('ignores the text of a fingerprint whose text is a value (volatile)', () => {
    const total = node({ resourceId: `${PKG}totalAmountLbl`, text: '$ 280.97' });
    const volatile = { ...fp(total), text: '', volatileText: true };
    expect(attributeSimilarity('text', volatile, node({ resourceId: `${PKG}totalAmountLbl`, text: '$ 448.91' }))).toBeNull();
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

describe('decide records why', () => {
  const t = { heal: 0.6, suspect: 0.4 };
  const cand = (score: number, refuse?: 'every-label-changed' | 'different-row') => ({
    node: shop,
    score,
    evidence: {},
    ...(refuse && { refuse }),
  });

  it('decide reports tie when the lead is within TIE_MARGIN', () => {
    const d = decide([cand(0.716), cand(0.673)], { heal: 0.6, suspect: 0.5 });
    expect(d).toMatchObject({ kind: 'suspect', reason: 'tie' });
  });

  it('decide reports the refuse rule', () => {
    const d = decide([cand(0.9, 'every-label-changed')], t);
    expect(d).toMatchObject({ reason: 'every-label-changed' });
  });

  it('decide reports below-threshold', () => {
    const d = decide([cand(0.5)], t);
    expect(d).toMatchObject({ kind: 'suspect', reason: 'below-threshold' });
  });

  it('decide reports no-candidate on an empty ranking', () => {
    expect(decide([], t)).toMatchObject({ kind: 'not-found', reason: 'no-candidate' });
  });

  it('decide returns the runner-up when healing', () => {
    const d = decide([cand(0.85), cand(0.41)], t);
    expect(d.kind).toBe('healed');
    expect(d.kind === 'healed' && d.runnerUp?.score).toBe(0.41);
  });

  it('decide puts the refuse rule before a tie', () => {
    const d = decide([cand(0.716, 'different-row'), cand(0.7)], t);
    expect(d).toMatchObject({ reason: 'different-row' });
  });
});
