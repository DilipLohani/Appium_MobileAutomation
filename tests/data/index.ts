import type { Customer } from '../../src/flows/shopping.flow.js';
import { sameName } from '../../src/pages/ids.js';
import type { Product } from '../../src/pages/products.page.js';
import basketData from './baskets.json' with { type: 'json' };
import catalogueData from './catalogue.json' with { type: 'json' };
import customerData from './customers.json' with { type: 'json' };

/** Expected products (the oracle). Names trimmed the way the pages report them. */
export const catalogue: Product[] = catalogueData.products.map((p) => ({ name: p.name.trim(), price: p.price }));
export const baskets: { id: string; items: string[] }[] = basketData.baskets;
export const shopper = customerData.shopper as Customer;
export const invalidNames: { label: string; value: string }[] = customerData.invalidNames;

export function expectedItems(names: string[]): Product[] {
  return names.map((n) => {
    const p = catalogue.find((c) => sameName(c.name, n));
    if (!p) throw new Error(`"${n}" is not in the catalogue`);
    return p;
  });
}

/** Sum to the cent (prices are binary floats). */
export const sumToCent = (ps: Product[]) => Math.round(ps.reduce((a, p) => a + p.price * 100, 0)) / 100;
