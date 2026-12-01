/**
 * Saves the page source of each screen the suite touches, for unit tests and the benchmark.
 *   APP_BUILD=v1 npm run capture        → tests/fixtures/v1/{form,products,cart}.xml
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

describe('capture fixtures', () => {
  it(`captures page sources for ${build}`, async () => {
    await (await byText('Male')).waitForExist({ timeout: 15_000 });
    await save('form');
    await $('android=new UiSelector().className("android.widget.EditText")').setValue('Fixture Shopper');
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
    await $('android=new UiSelector().className("android.widget.Button")').click();
    await (await byText('ADD TO')).waitForExist({ timeout: 15_000 });
    await save('products');
    for (let i = 0; i < 2; i++) await $(`(//*[starts-with(@text,"ADD TO ")])[1]`).click();
    await $('android=new UiSelector().resourceIdMatches(".*appbar_btn_cart")').click();
    await (await byText('Total Purchase Amount')).waitForExist({ timeout: 15_000 });
    await save('cart');
  });
});
