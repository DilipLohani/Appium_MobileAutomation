/**
 * Saves the page source of each screen the suite touches, for unit tests and the benchmark.
 *   APP_BUILD=v1 npm run capture        → tests/fixtures/v1/{form,products,products-scrolled,cart,terms}.xml
 *   APP_BUILD=v2-drift npm run capture  → tests/fixtures/v2/...
 * Uses raw selectors on purpose (it must work on any build, without healing).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, getAppBuild } from '../src/config/index.js';

const build = getAppBuild();
const dir = path.join(REPO_ROOT, 'tests', 'fixtures', build.split('-')[0]!);
const save = async (screen: string) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${screen}.xml`), await browser.getPageSource());
};
const byText = (t: string) => $(`android=new UiSelector().textContains("${t}")`);
const ID = (s: string) => `android=new UiSelector().resourceIdMatches(".*:id/${s}")`;
/** Raw (unhealed) add-to-cart by product name; scrolls until the row's button is on screen. */
const addByName = async (name: string) => {
  const btn = `//*[normalize-space(@text)="${name}"]/following-sibling::android.widget.LinearLayout//*[starts-with(@text,"ADD")]`;
  for (let i = 0; i < 12 && !(await $(btn).isExisting()); i++) {
    await driver.execute('mobile: scrollGesture', { elementId: (await $('android.support.v7.widget.RecyclerView')).elementId, direction: 'down', percent: 0.5 });
  }
  await $(btn).click();
};

describe('capture fixtures', () => {
  it(`captures page sources for ${build}`, async () => {
    await (await byText('Male')).waitForExist({ timeout: 15_000 });
    await save('form');
    await $('android=new UiSelector().className("android.widget.EditText")').setValue('Fixture Shopper');
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
    await $('android=new UiSelector().className("android.widget.Button")').click();
    await (await byText('ADD TO')).waitForExist({ timeout: 15_000 });
    await save('products');
    for (const name of ['Air Jordan 4 Retro', 'Air Jordan 9 Retro', 'Nike SFB Jungle']) await addByName(name);
    await save('products-scrolled');
    await $(ID('appbar_btn_cart')).click();
    await (await byText('Total Purchase Amount')).waitForExist({ timeout: 15_000 });
    await save('cart');
    const terms = await $('android=new UiSelector().textContains("terms")');
    await browser.execute('mobile: longClickGesture', { elementId: terms.elementId, duration: 2000 });
    await (await byText('Terms Of Conditions')).waitForExist({ timeout: 10_000 });
    await save('terms');
  });
});
