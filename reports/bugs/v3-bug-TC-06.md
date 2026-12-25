# Converse All Star is listed at $65.0; the catalogue price is $55

- Build: v3-bug · Tests: TC-06 [scroll-deep] · Severity: major · Found by: /heal
## Expected
Converse All Star costs **$55** (`tests/data/catalogue.json`, line 7; v1 shows `$55.0`,
`tests/fixtures/v1/products-scroll-2.xml`). The scroll-deep basket (Converse All Star, Jordan 6 Rings,
Nike SFB Jungle) totals **$336.97**.
## Actual
The product list shows **$65.0** for Converse All Star, and the cart uses it: the basket totals **$346.97**.
The cart's own sum is consistent, so only the catalogue check catches this: a customer would be
charged $10 too much.
## Steps to reproduce
1. Install `builds/general-store-v3-bug.apk`, enter any name, tap **Let's Shop**.
2. Scroll the product list to **Converse All Star** (third card; about two scrolls).
3. Read its price.
## Evidence
- Live check (Appium MCP, 2026-12-20): row `productName` = `Converse All Star`, `productPrice` = `$65.0`.
  Screenshot `reports/bugs/evidence/v3-bug-TC-06-products.png`, page source
  `reports/bugs/evidence/v3-bug-TC-06-products.xml`.
- Suite (RETRIES=0): `expected "price": 55, "total": 336.97 · received "price": 65, "total": 346.97`.
- Level 1: no heal events; every element was found by its known locator.
## Why this is not drift
§2: an assertion failed on a price the user sees. Expected values come from `tests/data/`, never from
the app; changing the catalogue to $65 would be a product decision.
