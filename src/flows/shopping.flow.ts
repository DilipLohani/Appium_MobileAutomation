import { cartPage } from '../pages/cart.page.js';
import { formPage } from '../pages/form.page.js';
import { productsPage } from '../pages/products.page.js';

export interface Customer {
  name: string;
  gender: string;
  country: string;
}

export async function fillForm(c: Customer) {
  await formPage.setName(c.name);
  await formPage.selectGender(c.gender);
  await formPage.selectCountry(c.country);
  await formPage.submit();
}

export async function addProducts(indices: number[]) {
  for (const i of indices) await productsPage.addToCartByIndex(i);
  await productsPage.openCart();
  await cartPage.waitUntilOpen();
}

export async function checkout() {
  await cartPage.acceptTerms();
  await cartPage.tickConsent();
  await cartPage.proceed();
}
