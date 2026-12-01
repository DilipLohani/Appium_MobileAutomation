import customers from '../data/customers.json' with { type: 'json' };
import { formPage } from '../../src/pages/form.page.js';

describe('Form validation', () => {
  it('@regression TC-02: submitting without a name shows the name-required toast', async () => {
    await formPage.selectGender(customers.shopper.gender);
    await formPage.selectCountry(customers.shopper.country);
    await formPage.submit();
    expect(await formPage.toastText()).toBe('Please enter your name');
  });
});
