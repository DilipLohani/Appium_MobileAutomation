import { el } from '../wdio/element.js';
import { APP_ID, parseAmount } from './ids.js';

const title = el('products.title', [{ using: 'id', value: APP_ID('toolbar_title') }]);
const cartButton = el('products.cartButton', [
  { using: 'id', value: APP_ID('appbar_btn_cart') },
  { using: 'id', value: APP_ID('toolbarCartButton'), addedFor: 'v2-drift' },
]);
const productList = el('products.list', [{ using: 'id', value: APP_ID('rvProductList') }]);

/** Row-scoped xpath parts. A product row is: name, then a LinearLayout holding price + add button. */
const nameIs = (name: string) => `//*[normalize-space(@text)="${name.trim()}"]`;
const rowControls = (name: string) => `${nameIs(name)}/following-sibling::android.widget.LinearLayout`;
/** The row's button by position (the non-price child of the row controls). */
const rowButton = (name: string) => `${rowControls(name)}/*[not(starts-with(@text,"$"))]`;
const addButton = (name: string) =>
  el(`products.addToCart[${name.trim()}]`, [
    { using: 'xpath', value: `${rowControls(name)}//*[@resource-id="${APP_ID('productAddCart')}"]` },
    { using: 'xpath', value: `${rowControls(name)}//*[@resource-id="${APP_ID('btnAddToBag')}"]`, addedFor: 'v2-drift' },
  ]);

export interface Product {
  name: string;
  price: number;
}

export const productsPage = {
  async isShown(): Promise<boolean> {
    const t = await title.get({ requireUsable: false });
    return t.waitUntil(async () => (await t.getText()) === 'Products', { timeout: 10_000 }).then(
      () => true,
      () => false,
    );
  },
  /** Fully visible rows (name and price both on screen), top to bottom. Assertion values: read directly. */
  async visibleProducts(): Promise<Product[]> {
    const out: Product[] = [];
    for (const n of await $$(`android=new UiSelector().resourceId("${APP_ID('productName')}")`).getElements()) {
      const name = (await n.getText()).trim();
      const price = $(`${rowControls(name)}//*[starts-with(@text,"$")]`);
      if (await price.isExisting()) out.push({ name, price: parseAmount(await price.getText()) });
    }
    return out;
  },
  /**
   * Scrolls the list until the product's row controls are on screen (down first, then back up).
   * Probes the row's button by position, not id or label, so it works on drifted builds too
   * (the price can be on screen while the button below it is still cut off).
   */
  async scrollTo(name: string) {
    const button = $(rowButton(name));
    // A short wait, not a plain check: after a scroll the list may still be settling.
    const onScreen = () => button.waitForExist({ timeout: 1_000 }).then(() => true, () => false);
    // The gesture's "can scroll more" result is unreliable here (false while the list still moves),
    // so the end of the list is detected by the visible rows no longer changing.
    const visibleNames = async () =>
      (await $$(`android=new UiSelector().resourceId("${APP_ID('productName')}")`).map((e) => e.getText())).join('|');
    const list = await productList.get({ requireUsable: false });
    for (const direction of ['down', 'up'] as const) {
      let before = await visibleNames();
      for (let i = 0; i < 15; i++) {
        if (await onScreen()) return;
        await driver.execute('mobile: scrollGesture', { elementId: list.elementId, direction, percent: 0.5, speed: 1500 });
        const after = await visibleNames();
        if (after === before && !(await onScreen())) break;
        before = after;
      }
    }
    if (!(await onScreen())) throw new Error(`Product "${name}" is not in the list`);
  },
  /** Taps the product's add button (adds it, or removes it when it is already added). */
  async tapAddToCart(name: string) {
    await this.scrollTo(name);
    await (await addButton(name).get()).click();
  },
  /** The row's button label, read directly: the non-price text in the row controls. */
  async addButtonText(name: string): Promise<string> {
    await this.scrollTo(name);
    return $(rowButton(name)).getText();
  },
  /** Top-bar counter; '' when absent (the app hides it at 0). */
  async cartCount(): Promise<string> {
    const counter = $(`android=new UiSelector().resourceId("${APP_ID('counterText')}")`);
    return (await counter.isExisting()) ? counter.getText() : '';
  },
  async openCart() {
    await (await cartButton.get()).click();
  },
};
