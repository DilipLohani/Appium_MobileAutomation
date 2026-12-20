# Cart's "Visit to the website to complete purchase" button is disabled; checkout is impossible

- Build: v3-bug · Tests: TC-08 · Severity: blocker · Found by: /heal
## Expected
With items in the cart and the terms accepted, **Visit to the website to complete purchase**
(`btnProceed`) is enabled and opens the website (TC-08). In v1 it is `enabled="true"`,
`clickable="true"` (`tests/fixtures/v1/cart.xml`).
## Actual
The same element (same id `btnProceed`, same text, same place: bounds `[58,2045][1022,2163]`) is
`enabled="false"`. Tapping it does nothing: the app stays on `CartActivity`.
## Steps to reproduce
1. Install `builds/general-store-v3-bug.apk`, enter any name, tap **Let's Shop**.
2. Tap **ADD TO CART** on any product, then the cart icon.
3. Tap **Visit to the website to complete purchase**.
## Evidence
- Live check (Appium MCP, 2026-12-20): `btnProceed` attribute `enabled` = `false`; after a tap the focused
  window is still `CartActivity`. Screenshot `reports/bugs/evidence/v3-bug-TC-08-cart.png`, page source
  `reports/bugs/evidence/v3-bug-TC-08-cart.xml`.
- Suite (RETRIES=0): `Element "cart.proceedButton" was found but is disabled.` (`ElementUnusableError`).
## Why this is not drift
§2: the element exists and is the right one, but it is disabled. No locator change can make a
disabled button work.
