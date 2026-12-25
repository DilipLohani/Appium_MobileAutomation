# General-Store app map

How the elements the suite uses are defined inside `apps/General-Store.apk`
(`com.androidsample.generalstore` 1.0), found by decoding it with apktool 3.0.3.
This decides which drift/bug mutations are possible without touching app logic.

| Suite element | Screen / layout | Resource id | Text source |
|---|---|---|---|
| `form.nameField` | `MainActivity` / `activity_main.xml` (`TextInputEditText`) | `nameField` | hint "Enter name here" (layout) |
| `form.maleOption` / `form.femaleOption` | `activity_main.xml` (`RadioButton` in `RadioGroup radioGender`) | `radioMale` / `radioFemale` | layout `android:text` |
| `form.countryDropdown` | `activity_main.xml` (`Spinner`) | `spinnerCountry` (shown item: `android:id/text1`) | country list in smali (`MainActivity`) |
| `form.shopButton` | `activity_main.xml` (`Button`) | `btnLetsShop` | layout `android:text="Let's  Shop"` |
| empty-name toast | `MainActivity` | — (system `Toast`) | **smali** `const-string "Please enter your name"` in `MainActivity.smali` |
| `products.title` | `AllProductsActivity` / `appbar_default.xml` | `toolbar_title` | set in code ("Products") |
| `products.addToCart` (list) | `product_list_item.xml` (`TextView` in RecyclerView) | `productAddCart` | layout "ADD TO CART" **and** smali adapter (`"ADD TO CART"` / `"ADDED TO CART"`) |
| `products.cartButton` | `appbar_default.xml` (`ImageButton`) | `appbar_btn_cart` | — |
| `cart.itemPrice` (list) | `CartActivity` list item | `productPrice` | set in code |
| `cart.total` | `activity_cart.xml` (`TextView` in `bottomBar`) | `totalAmountLbl` | set in code (`"$ " + total`) |
| `cart.terms` | `activity_cart.xml` (`TextView`) | `termsButton` | layout; long-press opens "Terms Of Conditions" dialog (smali) with "Close" button |
| `cart.consentCheckbox` | `activity_cart.xml` (`CheckBox`, no id) | — | layout "Send me e-mails on discounts…" |
| `cart.proceedButton` | `activity_cart.xml` (`Button`) | `btnProceed` | layout "Visit to the website to complete purchase" |
| checkout end state | `CartActivity$onCreate$2` starts **`WebViewActivity`** | — | — |

Notes:
- Kotlin synthetic views resolve ids by integer (`R.id`), so renaming an id in
  `public.xml` / `ids.xml` / layouts is safe; the `"totalAmountLbl"`-style
  strings in smali are only null-check messages.
- apktool writes `ids.xml` entries as `<id name="…" />`.
- Drift builds are signed with a local debug key, so the original APK must be
  uninstalled before installing a drift build (and vice versa).

## Observed behaviour (v1 on emulator, 2026-12-13)

What the E2E suite relies on, observed with a throwaway exploration spec:

| Behaviour | Observed |
|---|---|
| Defaults | Country spinner shows "Afghanistan"; "Male" is checked |
| Gender radios | Exclusive: selecting Female unchecks Male |
| Empty name / whitespace-only name | Error toast "Please enter your name"; stays on the form |
| Back on the form | Toast "Press BACK again to exit" |
| Products visible without scrolling | Air Jordan 4 Retro, Air Jordan 1 Mid SE (every other product needs a scroll) |
| Product row | `productName`, then a `LinearLayout` with `productPrice` ("$160.97", "$120.0") and `productAddCart` |
| Last row | Scrolling the name into view is not enough: its button can still be below the fold |
| Cart counter (`counterText`) | Absent at 0; "1", "2", … as items are added; disappears again when the only item is removed |
| Add toggle | "ADD TO CART" → "ADDED TO CART"; tapping again removes it and restores "ADD TO CART" |
| Open cart with nothing added | Toast "Please add some product at first"; stays on Products |
| Cart | Lists the chosen products in catalogue order with `productName` / `productPrice`; no add buttons |
| Total | `"$ " + sum`: Air Jordan 4 Retro + Air Jordan 9 Retro + Nike SFB Jungle → "$ 448.91" |
| Terms | Long-press `termsButton` → dialog "Terms Of Conditions", Lorem-ipsum body, button "CLOSE" (`android:id/button1`) |
| Consent checkbox | Not required: "Visit to the website…" is enabled without it |
| Back from cart | Returns to Products with the counter unchanged |
