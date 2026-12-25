import { addProducts, checkout, fillForm } from '../../src/flows/shopping.flow.js';
import { cartPage } from '../../src/pages/cart.page.js';
import { baskets, catalogue, expectedItems, shopper, sumToCent } from '../data/index.js';

describe('Cart', () => {
  for (const basket of baskets) {
    it(`@regression TC-06 [${basket.id}]: cart lists exactly the chosen products at catalogue prices and totals them to the cent`, async () => {
      await fillForm(shopper);
      await addProducts(basket.items);
      const expected = expectedItems(basket.items);
      // One comparison, so a wrong price and a wrong total show up in the same failure.
      expect({ items: await cartPage.items(), total: await cartPage.displayedTotal() }).toEqual({
        items: expected,
        total: sumToCent(expected),
      });
    });
  }

  it('@smoke TC-08: terms dialog opens and closes; consent + proceed opens the website', async () => {
    await fillForm(shopper);
    await addProducts([catalogue[0]!.name]);
    expect(await cartPage.openTerms()).toBe('Terms Of Conditions');
    await cartPage.closeTerms();
    expect(await cartPage.isTermsOpen()).toBe(false);
    await checkout();
    expect(await cartPage.checkoutCompleted()).toBe(true);
  });
});
