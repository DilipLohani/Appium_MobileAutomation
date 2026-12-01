import { el } from '../wdio/element.js';
import { APP_ID, parseAmount } from './ids.js';

const title = el('cart.title', [{ using: 'id', value: APP_ID('toolbar_title') }]);
const total = el('cart.total', [{ using: 'id', value: APP_ID('totalAmountLbl') }]);
const terms = el('cart.terms', [{ using: 'id', value: APP_ID('termsButton') }]);
const termsClose = el('cart.termsClose', [{ using: 'id', value: 'android:id/button1' }]);
const consent = el('cart.consentCheckbox', [{ using: '-android uiautomator', value: 'new UiSelector().className("android.widget.CheckBox")' }]);
const proceed = el('cart.proceedButton', [{ using: 'id', value: APP_ID('btnProceed') }]);

export const cartPage = {
  async waitUntilOpen() {
    const t = await title.get({ requireUsable: false });
    await t.waitUntil(async () => (await t.getText()) === 'Cart', { timeout: 10_000, timeoutMsg: 'Cart screen did not open' });
  },
  /** Prices are assertion values: read directly. */
  async itemPrices(): Promise<number[]> {
    const items = await $$(`android=new UiSelector().resourceId("${APP_ID('productPrice')}")`).getElements();
    const prices: number[] = [];
    for (const i of items) prices.push(parseAmount(await i.getText()));
    return prices;
  },
  async displayedTotal(): Promise<number> {
    return parseAmount(await (await total.get({ requireUsable: false })).getText());
  },
  async acceptTerms() {
    const t = await terms.get();
    await browser.execute('mobile: longClickGesture', { elementId: t.elementId, duration: 2000 });
    await (await termsClose.get()).click();
  },
  async tickConsent() {
    await (await consent.get()).click();
  },
  async proceed() {
    await (await proceed.get()).click();
  },
  async checkoutCompleted(): Promise<boolean> {
    return browser
      .waitUntil(async () => (await driver.getCurrentActivity()).endsWith('WebViewActivity'), { timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );
  },
};
