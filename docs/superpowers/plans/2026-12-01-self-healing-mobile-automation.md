# Self-Healing Mobile Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Java/TestNG suite with a TypeScript + WebdriverIO + Appium framework whose locators heal deterministically, whose failures are classified drift-vs-bug, whose healing accuracy is measured by a mutation benchmark, and whose AI agent (Claude Code + appium-mcp) fixes drift via a reviewable branch.

**Architecture:** A pure, device-free healing core (`src/healing/`: page-source parser, fingerprints, scorer, decision, labels) sits behind a small `DriverPort` interface, so it is unit-tested and benchmarked without an emulator. A WDIO adapter plugs it into page objects and Allure. A Node script mutates the decoded APK into `v2-drift` / `v3-bug` builds; the benchmark applies the same kinds of mutations to captured page-source XML at scale.

**Tech Stack:** Node 20, TypeScript (strict), WebdriverIO 10 (`@wdio/cli`, `@wdio/appium-service`, `@wdio/mocha-framework`, `@wdio/allure-reporter`), Appium 3 + UiAutomator2, Allure 2 (`allure-commandline`), Vitest 5 + `@vitest/coverage-v8`, `fast-xml-parser` 5, `tsx`, apktool 3 + Android build-tools 36.1.0 (`zipalign`, `apksigner`, `aapt2`), `appium-mcp` 2.

**Spec:** `docs/superpowers/specs/2026-12-01-self-healing-mobile-automation-design.md`

## Global Constraints

- Allure is the only human-facing report. No Extent, no WDIO HTML/spec-file reports (console `spec` reporter is fine).
- Assertions never go through healing. Healing applies only to *finding an element*.
- Every heal is recorded (old locator, new locator, score, per-attribute evidence, screenshot); a healed pass is labelled `passed-healed`, never `passed`.
- Starting thresholds: heal ≥ **0.80**, suspect **0.55–0.80**, not-found < **0.55**; live in `config/healing.json`; later set by benchmark calibration.
- False-heal-rate target: **≤ 2%**; CI fails above it.
- No hardcoded user paths; everything from env/config (`APP_BUILD` = `v1` | `v2-drift` | `v3-bug`).
- No hard waits (`browser.pause` forbidden); no locators in test files; no assertions in page objects.
- Commit patches/mutation specs, never generated APKs; `builds/` and the debug keystore are gitignored.
- Test names: `@smoke TC-01: <scenario>` / `@regression TC-03: <scenario>`; `@known-defect` for the v3 job.
- WDIO spec retries: 1. Fail-then-pass → label `flaky`.
- App package: `com.androidsample.generalstore`; activity resolved by Appium from the APK.
- This repo only. Do not touch any other repo.

## Review Focus

1. **Repeated identical elements** (the product list has many "ADD TO CART" buttons): healing must not jump to a different item — fingerprints carry the item's position among same-class siblings, and an exact tie between top candidates is `suspect`, never `healed`. Test in Task 3.
2. **Empty attributes on both sides** (blank text vs blank text, no content-desc vs none) must count as *no evidence*, not a perfect match — otherwise unrelated blank views score high. Test in Task 3.
3. **Learning fingerprints on the wrong build:** `LEARN=1` with `APP_BUILD` ≠ `v1` must refuse, so a drifted build can never overwrite the baseline. Test in Task 4.
4. **Missing APK for a build:** a clear error that names `npm run builds` instead of an Appium stack trace. Test in Task 1.
5. **Element found but not usable** (disabled / not displayed) must be labelled `likely-bug`, and an element that only exists after scrolling must be labelled `needs-review` (never `likely-bug`) when not found. Tests in Task 5 and Task 6.

---

## File Structure

```
apps/General-Store.apk                  moved from src/test/java/apkFile/
config/healing.json                     thresholds + weights
locators/fingerprints.json              baseline fingerprints (learned on v1)
src/config/index.ts                     env config, appPath()
src/healing/types.ts                    shared types
src/healing/page-source.ts              XML → UiNode[]
src/healing/similarity.ts               per-attribute similarity
src/healing/scorer.ts                   rankCandidates(), decide()
src/healing/labels.ts                   labelResult()
src/healing/store.ts                    fingerprint load/save + learn guard
src/healing/heal-log.ts                 HealEvent collection → reports/heal-report.json
src/healing/finder.ts                   findHealable() over DriverPort
src/wdio/driver-port.ts                 WDIO implementation of DriverPort
src/wdio/allure.ts                      heal steps/attachments, labels, categories.json
src/wdio/hooks.ts                       afterTest labelling, flaky, results.json
src/pages/{form,products,cart}.page.ts
src/flows/shopping.flow.ts
tests/specs/tc0{1,2,3}-*.e2e.ts
tests/data/customers.json
tests/unit/**.test.ts                   vitest, no device
tests/fixtures/{v1,v2}/*.xml            captured page sources
drift/mutations/{v2-drift,v3-bug}.json  declarative APK mutations
drift/apply.ts                          apply mutations to an apktool tree
scripts/make-drift-builds.sh            decode → apply → build → align → sign
scripts/capture-fixtures.ts             save page source per screen
scripts/demo.ts                         run suite per build, print table
benchmark/operators.ts                  page-source mutation operators
benchmark/generate.ts                   seeded mutants + ground truth
benchmark/run.ts                        metrics; --sweep; history; gate
benchmark/on-device.ts                  sample APK mutants on emulator
benchmark/history/*.json
wdio.conf.ts, tsconfig.json, vitest.config.ts, package.json
docs/framework.md, CLAUDE.md, .mcp.json, .claude/commands/heal.md
docs/adr/000{1..6}-*.md, docs/heal-sessions/<date>/
.github/workflows/ci.yml, README.md
```

---

### Task 1: Replace Java project with TS scaffold + config

**Files:**
- Delete: `pom.xml`, `testNGSuites/`, `src/main/`, `src/test/`, `.classpath`, `.project`, `.settings/`
- Move: `src/test/java/apkFile/General-Store.apk` → `apps/General-Store.apk` (drop `ApiDemos-debug.apk`)
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/config/index.ts`, `config/healing.json`, `docs/framework.md`, `CLAUDE.md`
- Test: `tests/unit/config.test.ts`

**Interfaces:**
- Produces:
  - `type AppBuild = 'v1' | 'v2-drift' | 'v3-bug'`
  - `getAppBuild(env?: NodeJS.ProcessEnv): AppBuild` — default `'v1'`; throws on unknown value listing the valid ones.
  - `appPath(build: AppBuild, root?: string): string` — `v1` → `apps/General-Store.apk`; others → `builds/general-store-<build>.apk`; throws `Error` containing `npm run builds` if the file is missing.
  - `loadHealingConfig(path?: string): HealingConfig` (type from Task 2) reading `config/healing.json`.
  - npm scripts: `test:unit`, `test:e2e`, `builds`, `demo`, `bench`, `allure`, `typecheck`, `lint` (lint optional).

- [ ] **Step 1: Write failing tests** in `tests/unit/config.test.ts`: `getAppBuild({})` → `'v1'`; `getAppBuild({APP_BUILD:'v9'})` throws /v1, v2-drift, v3-bug/; `appPath('v2-drift', tmpDir)` with no file throws /npm run builds/; `appPath('v1', repoRoot)` ends with `apps/General-Store.apk`.
- [ ] **Step 2:** Remove Java files, move APK, `npm init`, install devDeps from Tech Stack (pin exact current versions in `package.json`). `tsconfig.json`: `strict: true`, `module`/`moduleResolution` `NodeNext`, `types` `["node","@wdio/globals/types","@wdio/mocha-framework","vitest/globals"]`. If WDIO types fail on the latest TypeScript major, pin the newest TypeScript 5.x.
- [ ] **Step 3:** Run `npx vitest run tests/unit/config.test.ts` → FAIL (module missing).
- [ ] **Step 4:** Implement `src/config/index.ts`. `config/healing.json`: `{ "thresholds": { "heal": 0.80, "suspect": 0.55 }, "weights": { "resourceId": …, "text": …, "contentDesc": …, "className": …, "bounds": …, "parentClass": …, "siblingTexts": …, "siblingIndex": … } }` — weights are the builder's starting guess, summing to 1.
- [ ] **Step 5:** Run tests → PASS; `npx tsc --noEmit` → clean.
- [ ] **Step 6:** Write `docs/framework.md` in the format of an earlier framework (spec §7.7): purpose, core principles, locked stack + disallowed list (Extent, TestNG, `browser.pause`, axios), layout, numbered rules from Global Constraints, "humans and AI agents must follow this file; deviations are violations". `CLAUDE.md`: points to `docs/framework.md`, lists npm scripts, says Allure-only and never edit `locators/fingerprints.json` except via `LEARN=1` on v1 or `/heal`. `.gitignore`: `node_modules/ builds/ reports/ *.keystore .apktool-work/ coverage/`.
- [ ] **Step 7: Commit** `chore: replace Java/TestNG project with TypeScript scaffold`

---

### Task 2: Page-source parser and types

**Files:**
- Create: `src/healing/types.ts`, `src/healing/page-source.ts`
- Test: `tests/unit/page-source.test.ts`, `tests/fixtures/handmade/form.xml` (small hand-written UiAutomator2 page source: a LinearLayout with an EditText `nameField`, two RadioButtons, a Spinner with TextView `android:id/text1`, a Button `btnLetsShop`)

**Interfaces:**
- Produces (`types.ts`):
  - `interface Bounds { x1: number; y1: number; x2: number; y2: number }`
  - `interface UiNode { className: string; resourceId: string; text: string; contentDesc: string; bounds: Bounds; enabled: boolean; displayed: boolean; parentClass: string; siblingTexts: string[]; siblingIndex: number; xpath: string }` — `siblingIndex` = position among siblings of the same class under the same parent; `xpath` = absolute indexed path usable as a locator.
  - `type Attr = 'resourceId'|'text'|'contentDesc'|'className'|'bounds'|'parentClass'|'siblingTexts'|'siblingIndex'`
  - `type Fingerprint = Omit<UiNode,'enabled'|'displayed'|'xpath'> & { name: string; learnedFrom: AppBuild }`
  - `type LocatorUsing = 'id' | 'accessibility id' | 'xpath' | '-android uiautomator'`
  - `interface KnownLocator { using: LocatorUsing; value: string; addedFor?: AppBuild }`
  - `interface ElementSpec { name: string; locators: KnownLocator[] }`
  - `interface HealingConfig { thresholds: { heal: number; suspect: number }; weights: Record<Attr, number> }`
- Produces (`page-source.ts`): `parsePageSource(xml: string): UiNode[]` (all element nodes, document order; attributes `class`, `resource-id`, `text`, `content-desc`, `bounds="[x1,y1][x2,y2]"`, `enabled`, `displayed`); `locatorForNode(node: UiNode): KnownLocator` — `id` if `resourceId` non-empty and unique in the given nodes, else `accessibility id` if `contentDesc` unique, else `xpath`. Signature: `locatorForNode(node: UiNode, all: UiNode[]): KnownLocator`.

- [ ] **Step 1: Write failing tests:** parsing `form.xml` yields the Button with `resourceId === 'com.androidsample.generalstore:id/btnLetsShop'`, `bounds` numbers parsed, `enabled === true`; the two RadioButtons have `siblingIndex` 0 and 1 and each other's text in `siblingTexts`; `locatorForNode(button, nodes)` → `{using:'id', value:'com.androidsample.generalstore:id/btnLetsShop'}`; a node with duplicate empty ids falls back to `xpath`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `fast-xml-parser` (`ignoreAttributes:false`, `preserveOrder:true`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(healing): page-source parser and core types`

---

### Task 3: Similarity, ranking and heal decision

**Files:**
- Create: `src/healing/similarity.ts`, `src/healing/scorer.ts`
- Test: `tests/unit/scorer.test.ts`

**Interfaces:**
- Consumes: Task 2 types.
- Produces:
  - `attributeSimilarity(attr: Attr, fp: Fingerprint, node: UiNode): number | null` — value in [0,1], or **`null` when both sides are empty** (no evidence). Strings: normalised (lowercase, strip package prefix for ids, split camelCase/snake into tokens) token-overlap blended with edit-distance ratio; bounds: centre-distance decay relative to screen diagonal; siblingTexts: Jaccard; siblingIndex: 1 if equal, else decays.
  - `interface ScoredCandidate { node: UiNode; score: number; evidence: Partial<Record<Attr, number>> }`
  - `scoreNode(fp: Fingerprint, node: UiNode, weights: HealingConfig['weights']): ScoredCandidate` — weighted mean over attributes with non-null similarity, renormalising weights; a node with fewer than 2 non-null attributes scores 0.
  - `rankCandidates(fp, nodes, weights): ScoredCandidate[]` — descending.
  - `type HealDecision = { kind: 'healed'; best: ScoredCandidate } | { kind: 'suspect'; top: ScoredCandidate[] } | { kind: 'not-found'; top: ScoredCandidate[] }` (`top` = up to 3)
  - `decide(ranked: ScoredCandidate[], t: HealingConfig['thresholds']): HealDecision` — `healed` iff best ≥ `heal` **and** best − second > 0.05 (else `suspect`); `suspect` iff best ≥ `suspect`; else `not-found`.

- [ ] **Step 1: Write failing tests** (fingerprints built from `form.xml` nodes):
  - identical node → score ≥ 0.99, `decide` → `healed`.
  - same node with `resourceId` renamed `btnLetsShop`→`btnStartShopping` (text/class/bounds same) → `healed`, score ≥ 0.80.
  - id renamed **and** text changed → score in [0.55, 0.80) → `suspect` (this is the v2 "hard change" shape).
  - **empty-vs-empty:** `attributeSimilarity('text', fpWithEmptyText, nodeWithEmptyText)` → `null`; a blank `View` with only className matching scores 0.
  - **repeated items:** fingerprint of the 2nd of three identical buttons (same text/class, siblingIndex 1) ranks the siblingIndex-1 node first; if the 3 nodes are made fully identical including index → `suspect` (tie), never `healed`.
  - nothing similar → `not-found`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(healing): similarity scoring and heal decision`

---

### Task 4: Fingerprint store, learn guard, heal log

**Files:**
- Create: `src/healing/store.ts`, `src/healing/heal-log.ts`
- Test: `tests/unit/store.test.ts`, `tests/unit/heal-log.test.ts`

**Interfaces:**
- Produces:
  - `loadFingerprints(path?: string): Record<string, Fingerprint>` (default `locators/fingerprints.json`; missing file → `{}`)
  - `saveFingerprint(fp: Fingerprint, opts: { build: AppBuild; learn: boolean; path?: string }): void` — throws `LearnOnNonBaselineError` if `opts.build !== 'v1'`; writes sorted keys, 2-space JSON.
  - `fingerprintFromNode(name: string, node: UiNode, build: AppBuild): Fingerprint`
  - `interface HealEvent { test: string; element: string; build: AppBuild; decision: HealDecision['kind']; oldLocators: KnownLocator[]; newLocator?: KnownLocator; score?: number; evidence?: Partial<Record<Attr, number>>; candidates?: { locator: KnownLocator; score: number }[]; screenshot?: string; at: string }`
  - `class HealLog { record(e: HealEvent): void; forTest(test: string): HealEvent[]; write(path?: string): void }` — default `reports/<build>/heal-report.json`; `write` merges with an existing file of the same run.

- [ ] **Step 1: Write failing tests:** save on `v1` then load round-trips; `saveFingerprint(fp,{build:'v2-drift',learn:true})` throws `LearnOnNonBaselineError` and leaves the file unchanged; `HealLog` groups events by test and writes valid JSON.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat(healing): fingerprint store with baseline guard and heal log`

---

### Task 5: Result labelling (incl. flaky)

**Files:**
- Create: `src/healing/labels.ts`
- Test: `tests/unit/labels.test.ts`

**Interfaces:**
- Produces:
  - `type FailureKind = 'assertion' | 'element-unusable' | 'not-found' | 'suspect' | 'other'`
  - `type ResultLabel = 'passed' | 'passed-healed' | 'flaky' | 'likely-bug' | 'needs-review' | 'failed'`
  - `class ElementNotHealedError extends Error { decision: HealDecision; element: string }`, `class ElementUnusableError extends Error { element: string; reason: 'disabled' | 'not-displayed' }`
  - `classifyError(err: unknown): FailureKind` — `ElementNotHealedError` → `suspect`/`not-found` by `decision.kind`; `ElementUnusableError` → `element-unusable`; `AssertionError` / expect-webdriverio matcher errors → `assertion`; else `other`.
  - `labelResult(r: { passed: boolean; attempts: number; heals: HealEvent[]; failure?: FailureKind }): ResultLabel` — rules in order: passed & attempts>0 → `flaky`; passed & any `healed` event → `passed-healed`; passed → `passed`; failure `suspect`|`not-found` → `needs-review`; failure `assertion`|`element-unusable` with zero suspect events → `likely-bug`; else `failed`.

- [ ] **Step 1: Write failing tests** covering each rule, plus: assertion failure *with* a suspect heal in the same test → `needs-review` (not `likely-bug`); `not-found` → `needs-review` (Review Focus 5); fail-then-pass → `flaky` even if healed.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(healing): result labels with drift/bug/flaky rules`

---

### Task 6: Healable finder over DriverPort

**Files:**
- Create: `src/healing/finder.ts`
- Test: `tests/unit/finder.test.ts` (fake `DriverPort`)

**Interfaces:**
- Produces:
  - `interface DriverPort<E> { find(l: KnownLocator, timeoutMs: number): Promise<E | null>; pageSource(): Promise<string>; screenshot(): Promise<string /* base64 png */>; isUsable(e: E): Promise<{ enabled: boolean; displayed: boolean }> }`
  - `interface FinderContext { build: AppBuild; learn: boolean; test: string; config: HealingConfig; fingerprints: Record<string, Fingerprint>; log: HealLog; onHeal?: (e: HealEvent, png: string) => Promise<void> }`
  - `findHealable<E>(port: DriverPort<E>, spec: ElementSpec, ctx: FinderContext, opts?: { timeoutMs?: number; requireUsable?: boolean }): Promise<E>` — default timeout 10000 for the first locator, 2000 for the rest:
    1. Try each known locator in order. Found → if `ctx.learn`, `saveFingerprint` from the matching page-source node (match by locator); if `requireUsable` (default true for actions) and not usable → throw `ElementUnusableError`.
    2. None found, no fingerprint → throw `ElementNotHealedError` (`not-found`).
    3. Else parse page source, `rankCandidates`, `decide`. `healed` → find via `locatorForNode`, log event with screenshot, call `onHeal`, apply usability check, return. `suspect`/`not-found` → log event, throw `ElementNotHealedError`.
  - Never retries indefinitely; never calls `pause`.

- [ ] **Step 1: Write failing tests** with a fake port backed by `tests/fixtures/handmade/*.xml`: primary locator hit → no event; renamed id in fixture → `healed` event with `newLocator.using==='id'` and the new id; disabled button found → `ElementUnusableError`; `learn:true` on build `v2-drift` → throws `LearnOnNonBaselineError`; ambiguous tie → `ElementNotHealedError` with `decision.kind==='suspect'` and 2+ candidates logged.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; `npx vitest run --coverage` shows `src/healing/**` ≥ 90% lines.
- [ ] **Step 5: Commit** `feat(healing): healable finder with learn mode and usability checks`

---

### Task 7: APK drift-build pipeline

**Files:**
- Create: `drift/apply.ts`, `drift/mutations/v2-drift.json`, `drift/mutations/v3-bug.json`, `scripts/make-drift-builds.sh`, `docs/app-map.md`
- Test: `tests/unit/drift-apply.test.ts` (on a tiny fake apktool tree in `tests/fixtures/apktool/`)

**Interfaces:**
- Produces:
  - Mutation spec JSON: `{ "variant": "v2-drift", "mutations": [ { "op": "rename-id", "from": "btnProceed", "to": "btnCheckout", "note": "…" }, { "op": "set-string", "name": "…", "value": "…" }, { "op": "set-attr", "layout": "…", "id": "…", "attr": "android:enabled", "value": "false" }, { "op": "wrap", "layout": "…", "id": "…", "with": "FrameLayout" } ] }` — every mutation has a `note` saying what it simulates.
  - `applyMutations(treeDir: string, spec: MutationSpec): AppliedReport` — `rename-id` updates `res/values/public.xml`, `res/values/ids.xml` (if present) and every `@id/` / `@+id/` reference in `res/layout*/`; throws if `from` not found.
  - `npm run builds` → `scripts/make-drift-builds.sh`: checks `apktool` (suggest `brew install apktool`) and build-tools under `$ANDROID_HOME/build-tools/<latest>`; decodes `apps/General-Store.apk` into `.apktool-work/<variant>`; `npx tsx drift/apply.ts <dir> drift/mutations/<variant>.json`; `apktool b`; `zipalign -p 4`; signs with `builds/debug.keystore` (created with `keytool` if missing); outputs `builds/general-store-<variant>.apk`. Idempotent.

- [ ] **Step 1:** `brew install apktool`; decode the APK once and write `docs/app-map.md`: for each element the suite uses, which layout file, id, string resource (or "set in code"). This decides which mutations are possible via resources.
- [ ] **Step 2: Write failing tests** for `applyMutations` on the fake tree: rename-id changes public.xml + layout refs; unknown id throws; set-attr adds/overrides the attribute; wrap nests the element in the given container preserving its attributes.
- [ ] **Step 3:** FAIL → implement → PASS.
- [ ] **Step 4:** Fill `v2-drift.json` per spec §7.4: ≥ 3 easy drifts (id renames e.g. `btnProceed`→`btnCheckout`, `nameField`→`inputName`; a text change such as "ADD TO CART"→"ADD TO BAG" if resource-backed; one `wrap`) **plus exactly one hard change** (id rename + text change on the same element) that Task 3's scorer puts in the suspect band. Fill `v3-bug.json`: change the empty-name toast string (if resource-backed; else the builder picks another resource-level assertion-visible defect and notes it) and `android:enabled="false"` on the Proceed button.
- [ ] **Step 5:** Run `npm run builds`. Verify: `aapt2 dump resources builds/general-store-v2-drift.apk | grep btnCheckout` → present; `grep btnProceed` → absent; both APKs install: `adb install -r builds/general-store-v2-drift.apk` → `Success`.
- [ ] **Step 6: Commit** `feat(drift): reproducible v2-drift and v3-bug builds from the original APK`

---

### Task 8: WDIO wiring, pages, flows, TC-01..03 green on v1

**Files:**
- Create: `wdio.conf.ts`, `src/wdio/driver-port.ts`, `src/wdio/allure.ts`, `src/wdio/hooks.ts`, `src/wdio/element.ts`, `src/pages/form.page.ts`, `src/pages/products.page.ts`, `src/pages/cart.page.ts`, `src/flows/shopping.flow.ts`, `tests/specs/tc01-form.e2e.ts`, `tests/specs/tc02-name-toast.e2e.ts`, `tests/specs/tc03-cart-checkout.e2e.ts`, `tests/data/customers.json`, `scripts/capture-fixtures.ts`
- Generated + committed: `locators/fingerprints.json`, `tests/fixtures/v1/*.xml`, `tests/fixtures/v2/*.xml`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces:
  - `wdioPort: DriverPort<WebdriverIO.Element>` (`find` uses `$()` with `waitForExist`; returns `null` on timeout).
  - `el(name: string, locators: KnownLocator[]): { get(opts?: { requireUsable?: boolean }): Promise<WebdriverIO.Element> }` in `src/wdio/element.ts` — wraps `findHealable` with the per-test `FinderContext`.
  - Pages expose actions only (no expects). `FormPage`: `setName(s)`, `selectGender('male'|'female')`, `selectCountry(name)`, `submit()`, `toastText(): Promise<string>`. `ProductsPage`: `isShown(): Promise<boolean>`, `addToCartByIndex(i)`, `openCart()`. `CartPage`: `itemPrices(): Promise<number[]>`, `displayedTotal(): Promise<number>`, `acceptTerms()`, `tickConsent()`, `proceed()`, `checkoutCompleted(): Promise<boolean>`.
  - `shopping.flow.ts`: `fillForm(c: Customer)`, `addProducts(indices: number[])`, `checkout()`.
  - `hooks.ts`: `afterTest` computes `labelResult` (attempts from WDIO `result.retries.attempts`), adds Allure labels/tags (`heal-label:<label>`, `build:<build>`), appends to `reports/<build>/results.json` as `{ test, label, heals: number }`; `onComplete` writes `reports/<build>/allure-results/categories.json` (categories `Likely bug`, `Needs review` by message regex on the error classes; `Healed`/`Flaky` as tags — if Allure categories can match `passed`, add them as categories too) and `heal-report.json`.
  - `allure.ts`: `onHeal` → Allure step "Healed <element>" with JSON attachment (old/new locator, score, evidence) and PNG attachment with the healed element's bounds outlined (draw via `sharp` or by saving the raw screenshot plus bounds in the JSON if no image lib is added — builder's choice).
  - `wdio.conf.ts`: Appium service (`appium` from PATH, no hardcoded path), capabilities from `src/config` (`appium:app` = `appPath(getAppBuild())`, `appium:automationName` `UiAutomator2`, `appium:deviceName` from `DEVICE_NAME` default `emulator-5554`, `appium:autoGrantPermissions` true); Mocha with `grep` from `TAGS`; `specFileRetries: 0`, mocha `retries: 1`; reporters `spec` + `allure` (`outputDir: reports/<build>/allure-results`).
  - Toast read with `$('//android.widget.Toast')` + `waitForExist` — **not** through `el()` (it is an assertion target).

- [ ] **Step 1:** Write `tests/specs/*` per spec §7.2a with exact assertions: TC-01 `expect(await products.isShown()).toBe(true)`; TC-02 `expect(await form.toastText()).toBe('Please enter your name')`; TC-03 sum of `itemPrices()` (rounded to 2 dp) equals `displayedTotal()`, then after `checkout()` `expect(await cart.checkoutCompleted()).toBe(true)`. Data: `{ "name": "Test Shopper", "gender": "female", "country": "Argentina" }` (no personal names).
- [ ] **Step 2:** Start emulator (`emulator -avd Medium_Phone`), run `APP_BUILD=v1 npm run test:e2e` → FAIL (pages missing).
- [ ] **Step 3:** Implement wdio pieces, pages, flows. For `checkoutCompleted()`: on the emulator determine what Proceed opens (expected: a WebView — check `driver.getContexts()` for `WEBVIEW_*` or `getCurrentActivity()` change) and implement that signal; record the finding in `docs/app-map.md`.
- [ ] **Step 4:** `APP_BUILD=v1 npm run test:e2e` → 3 passing, labels all `passed`.
- [ ] **Step 5:** `APP_BUILD=v1 LEARN=1 npm run test:e2e` → `locators/fingerprints.json` populated for every element name used. `npx tsx scripts/capture-fixtures.ts` (drives through form → products → cart on the current build, saves `pageSource` per screen) for v1 and v2-drift → `tests/fixtures/{v1,v2}/{form,products,cart}.xml`.
- [ ] **Step 6:** Add a unit test `tests/unit/real-fixtures.test.ts`: for every fingerprint, ranking against `tests/fixtures/v1/<screen>.xml` gives `healed` with the original node (sanity of real data).
- [ ] **Step 7:** `npm run allure` (generate + open `reports/v1/allure-report`) → 3 tests, labels visible.
- [ ] **Step 8: Commit** `feat: WDIO suite TC-01..03 with healable page objects and Allure`

---

### Task 9: Drift/bug story on v2 and v3 + demo command

**Files:**
- Create: `scripts/demo.ts`
- Modify (only if needed to hit the story): `drift/mutations/*.json`, `config/healing.json` weights
- Test: `tests/unit/demo-table.test.ts`

**Interfaces:**
- Produces: `renderSummary(rows: { build: AppBuild; results: { test: string; label: ResultLabel; heals: number }[] }[]): string` (pure, tested); `npm run demo` = `npm run builds` if any APK missing → for each build run WDIO with `APP_BUILD` (v3 with `TAGS` including `@known-defect` jobs, exit code ignored) → read `reports/<build>/results.json` → print table in spec §7.5 shape plus counts line per build.

- [ ] **Step 1: Write failing test** for `renderSummary` with a fixed input, asserting the header `build      TC-01   TC-02   TC-03   result` and a row containing `v2-drift` and `needs-review`.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** `npm run demo`. Required outcome: v1 all `passed`; v2-drift ≥ 2 tests `passed-healed` and exactly one `needs-review`; v3-bug TC-02 and TC-03 `likely-bug`, 0 healed events. If not, adjust mutations/weights (never thresholds — those belong to the benchmark) and rerun.
- [ ] **Step 4:** Check Allure for v2 shows the "Healed …" steps with attachments.
- [ ] **Step 5: Commit** `feat: npm run demo showing heal vs bug across builds`

---

### Task 10: Offline healing benchmark + calibration

**Files:**
- Create: `benchmark/operators.ts`, `benchmark/generate.ts`, `benchmark/run.ts`, `benchmark/history/.gitkeep`
- Test: `tests/unit/benchmark-operators.test.ts`, `tests/unit/benchmark-metrics.test.ts`

**Interfaces:**
- Consumes: `parsePageSource`, `rankCandidates`, `decide`, fingerprints, `tests/fixtures/v1/*.xml`.
- Produces:
  - `type Operator = 'rename-id'|'change-text'|'change-content-desc'|'change-class'|'wrap'|'move'|'swap-sibling'|'remove'`
  - `applyOperator(nodesXml: string, targetXpath: string, op: Operator, rng: () => number): { xml: string; truthXpath: string | null }` — `truthXpath` = new xpath of the target, or `null` for `remove` (correct answer is refusal). `swap-sibling` swaps the target's attributes with a same-class sibling, so truth follows the original identity.
  - `generateMutants(opts: { seed: number; count: number; maxOpsPerMutant: 1 | 2 }): Mutant[]` — `Mutant = { id; screen; element; ops: Operator[]; xml; truthXpath }`; seeded PRNG (e.g. mulberry32), reproducible.
  - `evaluate(mutants, fingerprints, config): Metrics` — `Metrics = { total; correctHeal; wrongHeal; correctRefusal; missedHeal; precision; recall; falseHealRate; byOperator: Record<Operator, …> }` where heal = `decide().kind==='healed'`; wrong heal = healed to a node whose xpath ≠ truth (or truth is null); precision = correctHeal / (correctHeal+wrongHeal); recall = correctHeal / mutants with non-null truth; falseHealRate = wrongHeal / total.
  - `sweep(mutants, fingerprints, config, grid): { heal: number; suspect: number; metrics: Metrics }[]` and `pickThresholds(results, maxFalseHealRate = 0.02)` → max recall subject to the cap.
  - CLI `npm run bench -- [--seed 42] [--count 300] [--sweep] [--write-config] [--gate]`: prints a table like spec review item 1; writes `benchmark/history/<date>-<sha>.json`; `--write-config` updates `config/healing.json` thresholds with `"calibratedBy": "<history file>"`; `--gate` exits 1 if `falseHealRate > 0.02`.

- [ ] **Step 1: Write failing tests:** each operator on a small XML returns the expected truth (`remove` → `null`; `swap-sibling` truth = sibling's position); same seed → identical mutants; `evaluate` on 4 hand-made outcomes gives exact precision/recall/falseHealRate; `pickThresholds` respects the 2% cap.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** `npm run bench -- --seed 42 --count 300 --sweep --write-config` → thresholds chosen with false-heal ≤ 2%; rerun `npm run test:unit` and `npm run demo` to confirm the §7.5 story still holds with calibrated thresholds (if it breaks, adjust v2 mutations, not thresholds).
- [ ] **Step 4: Commit** `feat(benchmark): mutation benchmark, threshold calibration and history` (include the history JSON and updated `config/healing.json`).

---

### Task 11: On-device benchmark sample

**Files:**
- Create: `benchmark/on-device.ts`

**Interfaces:**
- Consumes: `drift/apply.ts` (`applyMutations`), `scripts/make-drift-builds.sh` building blocks, WDIO run with `APP_BUILD` override via `APP_PATH`.
- Produces: `npm run bench:device -- --count 10 --seed 7` — generates N random resource-level APK mutants (ops subset that resources support: rename-id, set-string, wrap, set-attr), builds each into `builds/bench/`, runs the suite with `APP_PATH` pointing at it, compares observed labels to expected (drift → healed/needs-review, removal → needs-review), writes `benchmark/history/device-<date>.json` with agreement rate vs offline prediction. Add `APP_PATH` override support to `src/config` (`appPath` returns it when set) with a unit test.

- [ ] **Step 1:** Add failing unit test for `APP_PATH` override → implement → PASS.
- [ ] **Step 2:** Implement script; run with `--count 5`; result file written with agreement rate.
- [ ] **Step 3: Commit** `feat(benchmark): on-device sample run validating offline results`

---

### Task 12: Level 2 agent — appium-mcp + /heal, recorded session

**Files:**
- Create: `.mcp.json`, `.claude/commands/heal.md`, `docs/heal-sessions/<date>/{transcript.md,verdicts.json,diff.patch}`

**Interfaces:**
- Consumes: `reports/<build>/heal-report.json`, `reports/<build>/results.json`, Allure attachments, `locators/fingerprints.json`, page objects' `el()` locator lists.
- Produces:
  - `.mcp.json`: `{ "mcpServers": { "appium-mcp": { "command": "npx", "args": ["-y", "appium-mcp@2"] } } }`
  - `/heal [build]` command instructions (spec §7.3): read reports; for each `passed-healed`, `needs-review`, `likely-bug` decide **UI drift** or **real bug** with reasoning, using appium-mcp to inspect the live screen when the report isn't conclusive; for drift: `git switch -c heal/<date>`, **append** the confirmed locator (`addedFor: <build>`) to the element's list in the page object, run `APP_BUILD=<build>` and `APP_BUILD=v1` e2e for affected tests, write `verdicts.json` (`[{ test, element, verdict: 'drift'|'bug', reasoning, change? }]`); for bugs: write `reports/bugs/<id>.md` (steps, expected, actual, evidence paths) and never edit tests/assertions; end with a PR-ready summary. Forbidden: changing thresholds, assertions, or `fingerprints.json` directly.

- [ ] **Step 1:** Write `.mcp.json` and `heal.md`.
- [ ] **Step 2:** Run `APP_BUILD=v2-drift npm run test:e2e`, then run `/heal v2-drift` in Claude Code. Expected: the suspect item resolved as drift, locator appended, v2 and v1 green on the heal branch.
- [ ] **Step 3:** Run `/heal v3-bug` on v3 results. Expected: both items `bug`, bug reports written, no code changes.
- [ ] **Step 4:** Save the transcript (remove personal data/secrets), `verdicts.json`, and `git diff main...heal/<date>` as `diff.patch` under `docs/heal-sessions/<date>/`. Merge the heal branch into `feat/self-healing-agent`; `npm run demo` → v2 row now all `passed`/`passed-healed` without suspect.
- [ ] **Step 5: Commit** `feat(agent): /heal command and recorded healing session`

---

### Task 13: ADRs

**Files:**
- Create: `docs/adr/0001-deterministic-runtime-healing-offline-ai.md`, `0002-never-heal-assertions.md`, `0003-append-known-locators.md`, `0004-patch-third-party-apk.md`, `0005-allure-only.md`, `0006-benchmark-driven-thresholds.md`

- [ ] **Step 1:** Each ≤ 1 page: Status, Context, Decision, Consequences, Alternatives (from spec §6 and the design discussion). 0006 cites the actual benchmark history file and numbers from Task 10.
- [ ] **Step 2: Commit** `docs: architecture decision records`

---

### Task 14: CI

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Jobs:
  - `unit-bench` (ubuntu, Node 20): `npm ci`, `npm run typecheck`, `npx vitest run --coverage` (upload coverage summary; produce a badge JSON via `json-summary` reporter), `npm run bench -- --seed 42 --count 300 --gate`, upload `benchmark/history` artifact.
  - `e2e` (ubuntu, KVM enabled, `reactivecircus/android-emulator-runner@v2`, API 34, x86_64; cache AVD): install apktool + Appium 3 + UiAutomator2, `npm run builds`, run `APP_BUILD=v1` and `APP_BUILD=v2-drift`; upload `reports/*/allure-results` and `heal-report.json`. Gating.
  - `e2e-known-defects`: same setup, `APP_BUILD=v3-bug`, `continue-on-error: true`; asserts via `results.json` that v3 labels are `likely-bug` (fails the job if a v3 test is `passed-healed`, which would mean a bug was healed).
- [ ] **Step 1:** Write workflow; validate locally with `npx action-validator` or `act -n` if available, else push and check the run.
- [ ] **Step 2:** Green run on GitHub (owner pushes when ready; until then local validation only).
- [ ] **Step 3: Commit** `ci: unit, benchmark gate and emulator e2e`

---

### Task 15: Portfolio README

**Files:**
- Modify: `README.md` (rewrite)

- [ ] **Step 1:** Sections: one-paragraph pitch; architecture diagram (Mermaid: test → el() → finder → scorer → Allure / heal-report → /heal agent → PR); "See it heal" (demo table from a real `npm run demo`, Allure screenshots, GIF placeholder `docs/media/heal-demo.gif` for the owner to record); benchmark numbers table from the latest history file + link to ADR 0006; link to `docs/heal-sessions/<date>/`; quick start (`npm ci`, `npm run builds`, `npm run demo`); project layout; ADR index; badges (CI, coverage, false-heal rate). Credit the General-Store practice APK as third-party and state only patches are distributed.
- [ ] **Step 2:** Check every command in the README runs as written on a clean clone (`git clone` to a temp dir, follow quick start through `npm run test:unit` and `npm run bench`).
- [ ] **Step 3: Commit** `docs: portfolio README`
