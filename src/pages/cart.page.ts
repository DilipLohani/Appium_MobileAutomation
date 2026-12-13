import { el } from '../wdio/element.js';
import { APP_ID, parseAmount } from './ids.js';
import type { Product } from './products.page.js';

const title = el('cart.title', [{ using: 'id', value: APP_ID('toolbar_title') }]);
const terms = el('cart.terms', [{ using: 'id', value: APP_ID('termsButton') }]);
const termsClose = el('cart.termsClose', [{ using: 'id', value: 'android:id/button1' }]);
const consent = el('cart.consentCheckbox', [{ using: '-android uiautomator', value: 'new UiSelector().className("android.widget.CheckBox")' }]);
const proceed = el('cart.proceedButton', [{ using: 'id', value: APP_ID('btnProceed') }]);

const byId = (id: string) => `android=new UiSelector().resourceId("${APP_ID(id)}")`;
const dialogTitle = byId('alertTitle');

export const cartPage = {
  async waitUntilOpen() {
    const t = await title.get({ requireUsable: false });
    await t.waitUntil(async () => (await t.getText()) === 'Cart', { timeout: 10_000, timeoutMsg: 'Cart screen did not open' });
  },
  /** Cart rows (name + price). Assertion values: read directly, never healed. */
  async items(): Promise<Product[]> {
    const names = await $$(byId('productName')).map((e) => e.getText());
    const prices = await $$(byId('productPrice')).map((e) => e.getText());
    return names.map((n, i) => ({ name: n.trim(), price: parseAmount(prices[i] ?? '') }));
  },
  /** Assertion value: read directly. */
  async displayedTotal(): Promise<number> {
    return parseAmount(await $(byId('totalAmountLbl')).getText());
  },
  /** Long-press the terms link; returns the dialog title. */
  async openTerms(): Promise<string> {
    const t = await terms.get();
    await browser.execute('mobile: longClickGesture', { elementId: t.elementId, duration: 2000 });
    await $(dialogTitle).waitForExist({ timeout: 10_000 });
    return $(dialogTitle).getText();
  },
  async closeTerms() {
    await (await termsClose.get()).click();
  },
  async isTermsOpen(): Promise<boolean> {
    return $(dialogTitle).waitForExist({ timeout: 3_000, reverse: true }).then(
      () => false,
      () => true,
    );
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
