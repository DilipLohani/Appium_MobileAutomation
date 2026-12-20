/**
 * Saves the page source of each screen the suite touches, for unit tests and the benchmark.
 *   APP_BUILD=v1 npm run capture        → tests/fixtures/v1/{form,products,products-scroll-N,cart,terms}.xml (+ .png, not for scroll-N)
 *   APP_BUILD=v2-drift npm run capture  → tests/fixtures/v2/...
 * Uses raw, drift-independent selectors on purpose (it must work on any build, without healing).
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, getAppBuild } from '../src/config/index.js';
import { APP_PACKAGE } from '../src/wdio/hooks.js';

const build = getAppBuild();
const dir = path.join(REPO_ROOT, 'tests', 'fixtures', build.split('-')[0]!);
const save = async (screen: string) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${screen}.xml`), await browser.getPageSource());
  // The "before" picture for the demo's before/after; scroll positions only need the XML.
  if (!screen.startsWith('products-scroll')) writeFileSync(path.join(dir, `${screen}.png`), Buffer.from(await browser.takeScreenshot(), 'base64'));
};
const byText = (t: string) => $(`android=new UiSelector().textContains("${t}")`);
const list = () => $('android.support.v7.widget.RecyclerView');
const productNames = async () => (await $$('android=new UiSelector().resourceIdMatches(".*:id/productName")').map((e) => e.getText())).join('|');
const scrollDown = async () => {
  const before = await productNames();
  await driver.execute('mobile: scrollGesture', { elementId: (await list()).elementId, direction: 'down', percent: 0.5, speed: 1500 });
  return (await productNames()) !== before;
};

async function openProducts() {
  await (await byText('Male')).waitForExist({ timeout: 15_000 });
  await $('android=new UiSelector().className("android.widget.EditText")').setValue('Fixture Shopper');
  if (await driver.isKeyboardShown()) await driver.hideKeyboard();
  await $('android=new UiSelector().className("android.widget.Button")').click();
  await (await byText('ADD TO')).waitForExist({ timeout: 15_000 });
}

/** Raw add by product name; scrolls down until the row's button is on screen. */
async function addByName(name: string) {
  const btn = $(`//*[normalize-space(@text)="${name}"]/following-sibling::android.widget.LinearLayout//*[starts-with(@text,"ADD")]`);
  for (let i = 0; i < 15 && !(await btn.isExisting()); i++) await scrollDown();
  await btn.click();
}

describe('capture fixtures', () => {
  it(`captures page sources for ${build}`, async () => {
    for (const f of readdirSync(dir).filter((x) => x.startsWith('products-scroll'))) rmSync(path.join(dir, f));
    await (await byText('Male')).waitForExist({ timeout: 15_000 });
    await save('form');

    // Every scroll position of the untouched product list.
    await openProducts();
    await save('products');
    for (let i = 1; i <= 15 && (await scrollDown()); i++) await save(`products-scroll-${i}`);

    // Cart and terms, from a fresh app.
    await driver.terminateApp(APP_PACKAGE);
    await driver.activateApp(APP_PACKAGE);
    await openProducts();
    for (const name of ['Air Jordan 4 Retro', 'Air Jordan 9 Retro', 'Nike SFB Jungle']) await addByName(name);
    await $('(//android.widget.ImageButton)[last()]').click();
    await (await byText('Total Purchase Amount')).waitForExist({ timeout: 15_000 });
    await save('cart');
    const terms = await byText('terms');
    await browser.execute('mobile: longClickGesture', { elementId: terms.elementId, duration: 2000 });
    await (await byText('Terms Of Conditions')).waitForExist({ timeout: 10_000 });
    await save('terms');
  });
});
