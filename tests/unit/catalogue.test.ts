import catalogue from '../data/catalogue.json' with { type: 'json' };
import baskets from '../data/baskets.json' with { type: 'json' };
import { parseAmount, sameName } from '../../src/pages/ids.js';

/** Products visible on the Products screen before scrolling (observed on v1, see docs/app-map.md). */
const FIRST_SCREEN = ['Air Jordan 4 Retro', 'Air Jordan 1 Mid SE'];

describe('amount and name helpers', () => {
  it('parses cart and list amounts', () => {
    expect(parseAmount('$ 448.91')).toBe(448.91);
    expect(parseAmount('$120.0')).toBe(120);
  });
  it('matches product names ignoring surrounding whitespace only', () => {
    expect(sameName('LeBron Soldier 12 ', 'LeBron Soldier 12')).toBe(true);
    expect(sameName('PG 3', 'PG 33')).toBe(false);
    expect(sameName('pg 3', 'PG 3')).toBe(false);
  });
});

describe('test data', () => {
  it('catalogue has the 10 products of v1 with unique names', () => {
    expect(catalogue.products).toHaveLength(10);
    expect(new Set(catalogue.products.map((p) => p.name.trim())).size).toBe(10);
    expect(catalogue.products.find((p) => p.name === 'Air Jordan 4 Retro')?.price).toBe(160.97);
  });
  it('every basket item is in the catalogue', () => {
    for (const b of baskets.baskets) {
      for (const item of b.items) expect(catalogue.products.some((p) => sameName(p.name, item))).toBe(true);
    }
  });
  it('baskets exercise scrolling and the trailing-space name', () => {
    const all = baskets.baskets.flatMap((b) => b.items);
    expect(all.some((n) => !FIRST_SCREEN.includes(n))).toBe(true);
    expect(all).toContain('LeBron Soldier 12');
  });
});
