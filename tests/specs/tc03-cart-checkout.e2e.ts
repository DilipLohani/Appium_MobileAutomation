import customers from '../data/customers.json' with { type: 'json' };
import { addProducts, checkout, fillForm } from '../../src/flows/shopping.flow.js';
import { cartPage } from '../../src/pages/cart.page.js';

describe('Cart and checkout', () => {
  it('@regression TC-03: cart total equals the sum of item prices and checkout opens the website', async () => {
    await fillForm(customers.shopper);
    await addProducts([0, 1]);

    const prices = await cartPage.itemPrices();
    const sum = Math.round(prices.reduce((a, b) => a + b, 0) * 100) / 100;
    expect(prices).toHaveLength(2);
    expect(await cartPage.displayedTotal()).toBe(sum);

    await checkout();
    expect(await cartPage.checkoutCompleted()).toBe(true);
  });
});
