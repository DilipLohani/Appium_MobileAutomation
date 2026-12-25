import { fillForm } from '../../src/flows/shopping.flow.js';
import { formPage } from '../../src/pages/form.page.js';
import { productsPage } from '../../src/pages/products.page.js';
import { catalogue, invalidNames, shopper } from '../data/index.js';

describe('Form', () => {
  it('@smoke TC-01: a valid form opens Products showing catalogue items and prices', async () => {
    await fillForm(shopper);
    expect(await productsPage.isShown()).toBe(true);
    const visible = await productsPage.visibleProducts();
    expect(visible.length).toBeGreaterThan(0);
    expect(visible).toEqual(catalogue.slice(0, visible.length));
  });

  for (const invalid of invalidNames) {
    it(`@regression TC-02 [${invalid.label}]: submitting without a name shows "Please enter your name" and stays on the form`, async () => {
      if (invalid.value) await formPage.setName(invalid.value);
      await formPage.selectCountry(shopper.country);
      expect(await formPage.toastAfter(() => formPage.submit())).toBe('Please enter your name');
      expect(await formPage.isShown()).toBe(true);
    });
  }

  it('@regression TC-03: gender options are exclusive and the chosen country is shown', async () => {
    expect(await formPage.isGenderChecked('male')).toBe(true);
    await formPage.selectGender('female');
    expect(await formPage.isGenderChecked('female')).toBe(true);
    expect(await formPage.isGenderChecked('male')).toBe(false);
    await formPage.selectCountry(shopper.country);
    expect(await formPage.selectedCountry()).toBe(shopper.country);
  });
});
