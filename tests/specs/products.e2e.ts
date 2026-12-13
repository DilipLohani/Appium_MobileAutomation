import { fillForm } from '../../src/flows/shopping.flow.js';
import { formPage } from '../../src/pages/form.page.js';
import { productsPage } from '../../src/pages/products.page.js';
import { catalogue, shopper } from '../data/index.js';

describe('Products', () => {
  it('@regression TC-04: opening an empty cart shows "Please add some product at first"', async () => {
    await fillForm(shopper);
    expect(await formPage.toastAfter(() => productsPage.openCart())).toBe('Please add some product at first');
    expect(await productsPage.isShown()).toBe(true);
  });

  it('@regression TC-05: adding toggles to ADDED TO CART and updates the counter; tapping again removes it', async () => {
    const product = catalogue[0]!.name;
    await fillForm(shopper);
    expect(await productsPage.cartCount()).toBe('');

    await productsPage.tapAddToCart(product);
    expect(await productsPage.addButtonText(product)).toBe('ADDED TO CART');
    expect(await productsPage.cartCount()).toBe('1');

    await productsPage.tapAddToCart(product);
    expect(await productsPage.addButtonText(product)).not.toBe('ADDED TO CART');
    expect(await productsPage.cartCount()).toBe('');
  });
});
