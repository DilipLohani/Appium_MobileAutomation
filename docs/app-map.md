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
