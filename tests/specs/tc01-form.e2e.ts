import customers from '../data/customers.json' with { type: 'json' };
import { fillForm } from '../../src/flows/shopping.flow.js';
import { productsPage } from '../../src/pages/products.page.js';

describe('Form', () => {
  it('@smoke TC-01: submitting a valid form opens the products screen', async () => {
    await fillForm(customers.shopper);
    expect(await productsPage.isShown()).toBe(true);
  });
});
