import { el } from '../wdio/element.js';
import { APP_ID } from './ids.js';

const title = el('products.title', [{ using: 'id', value: APP_ID('toolbar_title') }]);
const cartButton = el('products.cartButton', [{ using: 'id', value: APP_ID('appbar_btn_cart') }]);
const addToCart = (i: number) =>
  el(`products.addToCart[${i}]`, [{ using: 'xpath', value: `(//*[@resource-id="${APP_ID('productAddCart')}"])[${i + 1}]` }]);

export const productsPage = {
  async isShown(): Promise<boolean> {
    const t = await title.get({ requireUsable: false });
    return t.waitUntil(async () => (await t.getText()) === 'Products', { timeout: 10_000 }).then(
      () => true,
      () => false,
    );
  },
  async addToCartByIndex(i: number) {
    await (await addToCart(i).get()).click();
  },
  async openCart() {
    await (await cartButton.get()).click();
  },
};
