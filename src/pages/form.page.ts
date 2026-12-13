import { el } from '../wdio/element.js';
import { APP_ID } from './ids.js';

const nameField = el('form.nameField', [{ using: 'id', value: APP_ID('nameField') }]);
const maleOption = el('form.maleOption', [{ using: 'id', value: APP_ID('radioMale') }]);
const femaleOption = el('form.femaleOption', [{ using: 'id', value: APP_ID('radioFemale') }]);
const countryDropdown = el('form.countryDropdown', [{ using: 'id', value: APP_ID('spinnerCountry') }]);
const shopButton = el('form.shopButton', [{ using: 'id', value: APP_ID('btnLetsShop') }]);

export type Gender = 'male' | 'female';
const option = (g: Gender) => (g === 'female' ? femaleOption : maleOption);

export const formPage = {
  async isShown(): Promise<boolean> {
    return (await shopButton.get({ requireUsable: false })).isDisplayed();
  },
  async setName(name: string) {
    await (await nameField.get()).setValue(name);
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
  },
  async selectGender(gender: Gender) {
    await (await option(gender).get()).click();
  },
  /** Radio state is an assertion value: read from the element, not inferred. */
  async isGenderChecked(gender: Gender): Promise<boolean> {
    return (await (await option(gender).get({ requireUsable: false })).getAttribute('checked')) === 'true';
  },
  async selectCountry(country: string) {
    await (await countryDropdown.get()).click();
    // Data-driven list item: selected by its value, not a page element, so not healed.
    await $(`android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().text("${country}"))`).click();
  },
  /** The country the spinner shows (its single text child). */
  async selectedCountry(): Promise<string> {
    return (await countryDropdown.get({ requireUsable: false })).$('android.widget.TextView').getText();
  },
  async submit() {
    await (await shopButton.get()).click();
  },
  /** Toast text is an assertion target: read directly, never healed. Waits right after `trigger`, toasts are short-lived. */
  async toastAfter(trigger: () => Promise<void>): Promise<string> {
    await trigger();
    const toast = $('//android.widget.Toast');
    await toast.waitForExist({ timeout: 5_000 });
    return (await toast.getAttribute('name')) ?? '';
  },
};
