import { cartPage } from '../pages/cart.page.js';
import { formPage, type Gender } from '../pages/form.page.js';
import { productsPage } from '../pages/products.page.js';

export interface Customer {
  name: string;
  gender: Gender;
  country: string;
}

export async function fillForm(c: Customer) {
  await formPage.setName(c.name);
  await formPage.selectGender(c.gender);
  await formPage.selectCountry(c.country);
  await formPage.submit();
}

/** Adds each product by name, then opens the cart. */
export async function addProducts(names: string[]) {
  for (const name of names) await productsPage.tapAddToCart(name);
  await productsPage.openCart();
  await cartPage.waitUntilOpen();
}

export async function checkout() {
  await cartPage.tickConsent();
  await cartPage.proceed();
}
