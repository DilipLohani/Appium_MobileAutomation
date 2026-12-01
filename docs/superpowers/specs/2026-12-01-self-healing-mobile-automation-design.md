# Self-Healing Mobile Automation with an AI Agent — Design

Date: 2026-12-01
Status: Approved 2026-12-01
Branch: `feat/self-healing-agent`

## 1. Intent and why

This repo is the owner's personal learning project and public portfolio piece
(GitHub + LinkedIn) as an SDET. The current Java + Appium 8 + TestNG suite for
the General-Store practice APK is outdated. The goal is to replace it with a
modern framework whose centerpiece is **self-healing**: when the app's UI
changes, the suite tells **UI drift** apart from **real bugs**, heals drift
with evidence, and refuses to heal bugs.

What makes it stand out: the healing is *proven*, not claimed. The repo ships a
script that mutates the original APK into controlled "drift" and "bug" builds,
and a demo run shows the suite passing on v1, healing on v2, and correctly
failing on v3.

This is unrelated to any employer project; nothing outside this repo changes.

## 2. Goals

1. Rewrite the 3 existing scenarios (form submit, empty-name toast, add-to-cart
   + total + checkout) in TypeScript + WebdriverIO 10 + Appium 3 (UiAutomator2).
2. **Level 1 healing (deterministic, no AI, runs anywhere):** element
   fingerprints + similarity scoring that recover broken locators at runtime
   and write every heal to a report.
3. **Level 2 healing (AI agent, local):** a Claude Code command that, using
   appium-mcp and the Level 1 report, classifies each failure as drift or bug,
   updates page objects for drift (on a new git branch, ready for PR), and
   writes a bug report with evidence for bugs.
4. **Drift-build pipeline:** `scripts/make-drift-builds.sh` decompiles
   `General-Store.apk` with apktool, applies versioned patches, rebuilds, aligns
   and signs, producing `v2-drift` and `v3-bug` APKs.
5. **One-command demo:** `npm run demo` runs the suite against v1, v2, v3 and
   prints a summary table (passed / healed / failed-as-bug).
6. Framework rulebook `docs/framework.md` + `CLAUDE.md` (style of an earlier framework) so
   humans and agents extend the suite the same way.
7. GitHub Actions running v1 and v2 on an Android emulator (Level 1 only).
8. Portfolio-grade README: architecture diagram, demo GIF, Allure screenshots
   of a healed test.
9. **Healing benchmark:** generate many random UI mutations of the app,
   measure heal precision / recall / false-heal rate, use it to calibrate the
   thresholds, and publish the numbers (README + CI trend).
10. **Unit tests for the healing engine** using saved page-source XML
    fixtures; no emulator needed; coverage badge.
11. **Replayable AI healing session:** commit the `/heal` transcript and the
    resulting heal branch/PR diff under `docs/heal-sessions/`.
12. **Architecture Decision Records** in `docs/adr/` for the key trade-offs.
13. **Flake detection:** a test that fails then passes on retry is labelled
    `flaky` in Allure, never plain `passed`.

## 3. Non-goals

- iOS.
- Running the AI (Level 2) in CI or calling the Anthropic API directly. Local
  via Claude Code only for now; a CI option may come later.
- Maestro version of the tests (possible later side experiment).
- Keeping the Java code in the working tree (it stays in git history).

## 4. Anti-goals (failure even if it "works")

- **Healing that hides a real bug.** Healing only ever applies to *finding an
  element*. Assertions on values (texts, totals, toast messages) are never
  healed. A heal below the confidence threshold fails the test.
- **Silent healing.** Every heal is recorded with old locator, new locator,
  score, and per-attribute evidence; a healed run is reported as "passed
  (healed)", never plain "passed".
- **Works-on-my-machine demo.** No hardcoded user paths; everything from
  config/env; CI proves it runs on a clean machine.
- **Redistributing modified APKs.** Only patches + script are committed;
  generated APKs go to a gitignored `builds/` folder.

## 5. Constraints

- macOS dev machine; available: Java 17, Node 20, Appium 3 with UiAutomator2
  7.x, Android SDK build-tools 36.1.0 (`apksigner`, `zipalign`, `aapt2` present
  but not on PATH), AVD `Medium_Phone`. Missing: `apktool` (install via brew).
- App: `com.androidsample.generalstore` 1.0, minSdk 21, targetSdk 32. Native
  Android views with resource ids (e.g. `nameField`, `radioMale`,
  `radioFemale`, `btnLetsShop`, `appbar_btn_cart`, `productPrice`,
  `totalAmountLbl`, `termsButton`, `btnProceed`), country spinner via
  `android:id/text1`, toast read via `//android.widget.Toast`.
- No Anthropic API key in the environment; Level 2 runs through the owner's
  Claude Code subscription.

## 6. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. Build an own demo app with v1/v2/v3 | Strongest demo incl. logic bugs; most work | Not chosen |
| **B'. Decompile + patch General-Store** | Real, reproducible UI drift on the app already known; logic bugs limited to resource/visibility changes | **Chosen** by owner |
| B. Fake drift by breaking locators in test code | Cheapest; reviewers see it's staged | Rejected |

Healing placement: considered AI-at-runtime (LLM picks element during the
test). Rejected: slow, costly, nondeterministic, and the classic way
self-healing hides bugs. Chosen: deterministic runtime healing (Level 1) +
offline AI review that changes code via a reviewable branch (Level 2).

Stack: TypeScript + WebdriverIO + Appium, organised like the owner's
an earlier framework (rulebook, pages, flows). Chosen over Maestro because
the portfolio should show framework design and the healing engine needs real
code hooks.

## 7. Design

### 7.1 Repo layout

```
apps/General-Store.apk           original (already public practice app)
patches/v2-drift/                apktool-tree patches: ids, texts, layout wrap
patches/v3-bug/                  patches that introduce real defects
scripts/make-drift-builds.sh     decompile → patch → build → zipalign → sign
builds/                          generated APKs (gitignored)
src/config/                      env-driven config (APP_BUILD=v1|v2|v3, device)
src/healing/                     fingerprint, scorer, healable finder, reporter
src/pages/                       FormPage, ProductsPage, CartPage
src/flows/                       fillForm, addProductsToCart, checkout
tests/specs/                     TC-01..TC-03 (+ tags @smoke/@regression)
locators/fingerprints.json       baseline fingerprints learned from v1
reports/                         heal-report.json, allure-results, screenshots
benchmark/                       mutation generator, runner, results history
tests/unit/ + tests/fixtures/    healing-engine unit tests + page-source XMLs
docs/adr/                        architecture decision records
docs/heal-sessions/              committed /heal transcripts + diffs
.claude/commands/heal.md         Level 2 agent command
.mcp.json                        appium-mcp server config
docs/framework.md, CLAUDE.md     rulebook for humans + agents
.github/workflows/mobile.yml     emulator CI (v1 + v2, Level 1)
```

### 7.2 Level 1 — healing engine

- **Fingerprint** per logical element (e.g. `cart.checkoutButton`): resource
  id, text, content-desc, class, approximate bounds, parent class, sibling
  texts. Captured automatically from page source in a `LEARN=1` run on v1 and
  stored in `locators/fingerprints.json` (committed).
- **Healable finder:** page objects declare elements by logical name + an
  **ordered list of known locators** (v1 first; Level 2 appends locators it
  confirms for later builds, so every known build keeps passing without
  healing and nothing ever needs "reverse healing"). On lookup: try each known
  locator (with explicit wait). If none is found,
  fetch page source, score every candidate node against the fingerprint
  (weighted attribute similarity), and:
  - score ≥ 0.80 → use it, record a heal;
  - 0.55–0.80 → fail with "suspect heal" + top candidates in the report;
  - < 0.55 → fail as not found.
  Weights and thresholds live in config and are the builder's to tune.
- **Healing shows up in Allure** (the only report): per heal, an Allure step
  + attachments with test, element, old locator, new locator, score,
  per-attribute evidence, and a screenshot with the healed element
  highlighted. Results are labelled via Allure `categories.json`
  (`Healed`, `Likely bug`, `Needs review`) and Allure labels/tags so they
  can be filtered in the report.
- `reports/heal-report.json` is **machine data only** (input for the Level 2
  agent and the demo summary), not a report people read.
- Assertions use plain `expect` — never routed through healing.
- **Level 1 failure classification** (deterministic, so the demo runs without
  Claude Code). Each test result gets one label:
  - `passed` — no heals;
  - `passed-healed` — passed with ≥1 heal ≥ 0.80;
  - `likely-bug` — an assertion failed, or a found element is disabled /
    not displayed when the step needs it, with zero suspect heals in the test;
  - `needs-review` — a suspect heal (0.55–0.80) or element not found.
  Labels are "likely" by design; Level 2 gives the final verdict.

### 7.2a Test scenarios (rewritten, with real end-state assertions)

Adding/strengthening assertions is in scope:
- **TC-01 Form submit:** fill name, gender, country, submit → assert the
  products screen is shown (toolbar title / product list visible).
- **TC-02 Empty-name toast:** submit without name → assert toast text
  "Please enter your name".
- **TC-03 Cart + checkout:** add two products, open cart → assert sum of
  item prices equals displayed total; accept terms (long-press + close
  dialog), tick checkbox, proceed → assert the checkout end state (the app
  opens a web view after Proceed; the builder confirms the exact signal on the
  emulator, e.g. a WEBVIEW context or a changed activity).

### 7.3 Level 2 — AI agent (local)

`/heal` command in Claude Code:
1. Reads the latest heal report, failed test results, screenshots.
2. Reviews **every** heal and every `needs-review` / `likely-bug` result; for
   anything not certain from the report, uses appium-mcp to open the same build
   on the emulator and inspect the live screen.
3. Classifies each issue: **UI drift** or **real bug**, with reasoning.
4. Drift → appends the confirmed locator to the element's known-locator list
   (and refreshes its fingerprint) on a new git branch `heal/<date>`, re-runs
   the affected tests on that build **and on v1**, and summarises the diff for
   a PR (the owner opens/pushes it). These branches are meant to be merged;
   because locators are appended, v1 stays green.
5. Bug → writes `reports/bugs/<id>.md` with steps, expected vs actual,
   screenshot paths. Never edits tests to make a bug pass.

### 7.4 Drift builds

`make-drift-builds.sh`: checks for apktool/build-tools, decodes the original
to a temp dir, applies `patches/<variant>/`, rebuilds, zipaligns, signs with a
generated debug keystore (gitignored), writes `builds/general-store-<variant>.apk`.

- **v2-drift** (should heal): rename resource ids (e.g. `btnProceed` →
  `btnCheckout`, `nameField` → `inputName`), change button texts
  (e.g. "ADD TO CART" → "ADD TO BAG"), wrap a view in an extra container.
  Include **exactly one harder change** that Level 1 scores in the suspect
  band (0.55–0.80), e.g. an id rename *plus* text change on the same element,
  so the demo shows Level 2 resolving what Level 1 refused to guess.
- **v3-bug** (must fail, must not heal): change the empty-name toast message
  (assertion failure), and set `android:enabled="false"` on the Proceed button
  so the element is found but disabled (classified `likely-bug`, not
  `needs-review`). If the builder finds a resource-level change that breaks
  checkout more naturally, it may substitute it, keeping the
  "found-but-broken" property.

Exact patch contents are the builder's call within these categories; each
patch has a one-line note on what it simulates.

### 7.5 Demo and reporting

`npm run demo` = build variants (if missing) → run suite per variant →
summary table:

```
build      TC-01   TC-02   TC-03         result
v1         pass    pass    pass          baseline
v2-drift   healed  healed  needs-review  N heals, 1 for agent review
v3-bug     pass    BUG?    BUG?          2 likely bugs, 0 heals
```

Exact cells depend on the final patches; the story must be: v1 green, v2
mostly auto-healed with one item handed to the agent, v3 flagged as bugs and
never healed. After `/heal` on v2 and merging its branch, v2 runs green.

Allure report per variant (build shown as an Allure environment/label). The
console summary table is just stdout. README embeds the table, Allure
screenshots of a healed test,
an architecture diagram, and a GIF of the v2 run + `/heal` session (owner
records the GIF).

### 7.6 CI

GitHub Actions on `ubuntu-latest` with an Android emulator action: build
variants, run v1 and v2-drift, upload the Allure report (and heal-report.json
for the agent) as artifacts. v3 is
expected to fail and runs as a separate non-gating job.

### 7.6a Healing benchmark

Purpose: turn "it healed 3 tests" into measured evidence and calibrate the
thresholds.

- **Mutation generator** (`benchmark/`): from the decoded v1 apktool tree,
  produce N (default 100+, seeded, reproducible) mutants, each applying one
  or two random operators to a *target element* used by the suite:
  rename id, change text, change content-desc, change class/widget type,
  wrap in extra container, move/reorder, swap with a similar sibling,
  remove element (the "should refuse" case). Each mutant records ground truth:
  which element is the correct match, or "no correct match".
- **Two measurement modes:**
  - *Offline (fast, default, CI):* capture v1 page-source XML per screen once,
    apply the same operators to the XML directly, run the scorer → no
    emulator, seconds to run. This is what CI tracks.
  - *On-device (slow, occasional):* rebuild a sample of mutant APKs and run
    the real suite, to validate that offline results match reality.
- **Metrics:** correct heal, wrong heal (healed to a different element),
  correct refusal, missed heal (refused but a correct match existed);
  derived heal precision, recall, false-heal rate. Per-operator breakdown.
- **Calibration:** threshold sweep → choose thresholds that keep the
  false-heal rate at or below a target (starting target ≤ 2%) while
  maximising recall; chosen values written to config with the run that
  justified them.
- **Publishing:** results JSON appended to `benchmark/history/`; README shows
  the latest numbers; CI fails if the false-heal rate goes above the target.

### 7.6b Healing-engine unit tests

- Test framework for unit tests is the builder's choice (fast, TS-native),
  separate from the WDIO e2e run, no device needed.
- Fixtures: real page-source XML captured from v1 and v2 screens in
  `tests/fixtures/`.
- Cover: fingerprint extraction, each attribute similarity, overall scoring,
  threshold bands, tie-breaking, the "disabled/not-displayed → likely-bug"
  rule, and the result-label logic.
- Coverage reported as a README badge (generated in CI).

### 7.6c Replayable AI healing session

After running `/heal` on v2, commit under `docs/heal-sessions/<date>/`:
the agent's transcript (with any secrets/personal data removed), its
drift-vs-bug verdicts, and the resulting diff. The README links it so
visitors can read the agent's reasoning, not only watch a GIF.

### 7.6d Architecture Decision Records

`docs/adr/NNNN-title.md`, short format (context, decision, consequences).
At least:
1. Deterministic runtime healing + offline AI, not LLM-at-runtime.
2. Never heal assertions; drift vs bug classification.
3. Append known locators instead of replacing them.
4. Decompile + patch a third-party APK; commit patches, not APKs.
5. Allure as the only report.
6. Benchmark-driven thresholds.

### 7.6e Flake detection

- Failed specs retry once (WDIO spec retry).
- Fail-then-pass → Allure category `Flaky` + label; the demo summary shows
  `flaky` instead of `pass`.
- Retries never apply to the v3 `@known-defect` job's verdicts (a bug that
  "passes on retry" is still reported as flaky, not hidden).

### 7.7 Conventions borrowed from an earlier framework

(The owner's work framework, Playwright + TS; summarised here so the builder
doesn't need it.)
- `docs/framework.md` is the single "authoritative definition": purpose, core
  principles, locked tech stack with an explicit *disallowed* list, layout,
  and numbered rules. It states humans and AI agents must follow it and that
  deviations are framework violations.
- Strict TypeScript; config from env (`.env.<env>` / `APP_BUILD`), no
  hardcoded paths.
- Page Objects in `src/pages/` (locators + actions, **no assertions**);
  business flows in `src/flows/`; **no locators in tests**; **no hard waits**.
- One `test()`/`it()` per scenario, named `@smoke TC-01: <scenario>` /
  `@regression TC-03: <scenario>`; run groups with `--grep @smoke`.
- A `@known-defect` tag for tests expected to fail until a product fix
  (used here for the v3 job), excluded from gating runs by default.
- **Allure is the only human-facing report** (owner's decision). No Extent,
  no WDIO spec/HTML report beyond console output.

## 8. Decided by the owner

- Approach B' (decompile + patch General-Store).
- Two-level healing as described; Level 2 local-first via Claude Code.
- Full replacement of the Java framework is acceptable.
- Allure is the only report.
- Add the benchmark, unit tests, replayable /heal session, ADRs and flake
  detection (review items 1–5).

## 9. Calls made by Claude (owner can override)

- TypeScript + WebdriverIO 10 (current major; spec originally said 9) + Mocha (not Cucumber) + Allure.
- Old Java sources and `ApiDemos-debug.apk` removed from the working tree;
  `General-Store.apk` moved to `apps/`.
- Thresholds 0.80 / 0.55 as starting values.
- Work happens on branch `feat/self-healing-agent`.
- Page objects keep an ordered list of known locators; Level 2 appends
  rather than replaces, so heal branches can be merged and v1 stays green.
- Level 1 labels results `passed / passed-healed / likely-bug / needs-review`;
  the demo runs without Claude Code, and Level 2 gives the final verdict.
- v2 contains exactly one change in the suspect band so the agent has
  something visible to resolve.
- v3 uses a disabled Proceed button + changed toast text (found-but-broken).
- Assertions added for TC-01 and the checkout end state of TC-03.

## 10. Left to the builder

- Exact similarity algorithm and weights.
- Exact patch contents within the v2/v3 categories.
- Emulator action choice and caching in CI.
- README visuals beyond the required items.
