import { el } from '../wdio/element.js';
import { APP_ID } from './ids.js';

const nameField = el('form.nameField', [{ using: 'id', value: APP_ID('nameField') }]);
const maleOption = el('form.maleOption', [{ using: 'id', value: APP_ID('radioMale') }]);
const femaleOption = el('form.femaleOption', [{ using: 'id', value: APP_ID('radioFemale') }]);
const countryDropdown = el('form.countryDropdown', [{ using: 'id', value: APP_ID('spinnerCountry') }]);
const shopButton = el('form.shopButton', [{ using: 'id', value: APP_ID('btnLetsShop') }]);

export const formPage = {
  async setName(name: string) {
    await (await nameField.get()).setValue(name);
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
  },
  async selectGender(gender: string) {
    await (await (gender === 'female' ? femaleOption : maleOption).get()).click();
  },
  async selectCountry(country: string) {
    await (await countryDropdown.get()).click();
    // Data-driven list item: selected by its value, not a page element, so not healed.
    await $(`android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().text("${country}"))`).click();
  },
  async submit() {
    await (await shopButton.get()).click();
  },
  /** Toast text is an assertion target: read directly, never healed. */
  async toastText(): Promise<string> {
    const toast = await $('//android.widget.Toast');
    await toast.waitForExist({ timeout: 5_000 });
    return toast.getText();
  },
};
