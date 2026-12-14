# Portfolio 9/10 — Design

Date: 2026-12-13
Status: Draft, awaiting owner approval
Branch: `feat/self-healing-agent`
Builds on: `2026-12-01-self-healing-mobile-automation-design.md` (still valid
where this doc does not override it)

## 1. Intent and why

Personal SDET portfolio piece (GitHub + LinkedIn). An external review rated the
repo 6.5/10: strong engine, but a stale Java README, a healing engine that fails
its own benchmark (8.3% false-heal vs 2% cap), no AI agent despite the branch
name, no CI, and weak scenarios (TC-01 only checks that a screen opened; TC-02
checks one toast). The owner wants a solid 9–9.5/10 and is happy to replace
anything to get there. The owner chose: **build the `/heal` AI agent, small and
polished, with one committed real session.**

A reviewer should be able to see, in under five minutes and without a device:
meaningful tests with real oracles, healing proven by numbers, an AI agent that
fixes drift and files bugs, and green CI.

## 2. Goals

1. **New E2E suite** written from exploring the app, replacing TC-01..03.
   Tests assert behaviour the app really has, against a known product
   catalogue, not "screen opened".
2. **Healing engine fixed** so the benchmark passes its gate (false-heal ≤ 2%)
   with the best recall achievable, and thresholds calibrated by the sweep.
3. **`/heal` agent** (Claude Code project command) that turns a failed run into
   a heal branch (drift) or a bug report (bug), plus one real committed session.
4. **Drift/bug builds** updated to hit the new suite, including a bug that
   healing must not hide.
5. **CI** on GitHub Actions: unit + typecheck + benchmark gate on every push;
   emulator E2E (v1, v2-drift) on main and on manual trigger.
6. **Portfolio README** + short ADRs.

## 3. Non-goals

- iOS; an own demo app; LLM calls at test runtime; running `/heal` in CI.
- Coverage of every country or every product (data-driven samples are enough).

## 4. Anti-goals

- Assertions about things the app does not do (e.g. the entered name is not
  shown anywhere after submit, so no test claims it is).
- Healing or the agent turning a bug green (v3 price/typo/disabled bugs must fail).
- Tuning weights or test data until numbers look good; the benchmark numbers in
  the README are whatever the committed code produces.
- Flaky E2E: every test starts from a fresh app, uses WebdriverIO waits only.

## 5. Constraints

- `docs/framework.md` rules stay in force (Allure only, no hand edits of
  `fingerprints.json`, thresholds only from the sweep, append-only locators,
  pages have no assertions, specs have no locators). This work updates
  framework.md where the suite/agent changes (test list, catalogue data,
  `/heal`, committed bug reports).
- App facts (from apktool + emulator, `com.androidsample.generalstore` 1.0):
  - 10 products with fixed names/prices: Air Jordan 4 Retro 160.97, Air Jordan
    1 Mid SE 120, Nike Blazer Mid '77 110, Converse All Star 55, Air Jordan 9
    Retro 170.97, Jordan 6 Rings 165, Jordan Lift Off 115, LeBron Soldier 12
    130 (name has a trailing space), PG 3 110, Nike SFB Jungle 116.97.
  - "ADD TO CART" → "ADDED TO CART" on tap; tapping again removes the item.
  - Top-bar cart counter (`counterText`) reflects items added.
  - Opening the cart with nothing added → toast "Please add some product at first".
  - Cart lists selected products; total label `"$ " + sum` (float).
  - Long-press terms → dialog "Terms Of Conditions" + "Close".
  - Proceed → `WebViewActivity` (google.com).
  - Empty name → error toast "Please enter your name".
- Behaviours not yet observed on device (total formatting for float sums,
  whitespace-only names, counter text at 0, back-press toast) are verified on
  v1 first; tests assert only what v1 is seen to do.

## 6. Approaches

**Agent (owner's pick: A).** A — small polished Claude Code command + one
committed real session: most distinctive, reviewable without running it.
B — drop the agent, spend the time on Level 1 + CI: simpler, but loses the
story the project is named for.

**Test oracle (my call).** A product catalogue fixture (`tests/data/catalogue.json`)
as the expected source of names/prices, so tests catch wrong prices, not just
"total = sum of what's shown". Alternative — only internal consistency (current
TC-03) — misses a mispriced product, which is exactly the bug healing must not hide.

**Engine fix (my call).** Fix the scorer's known failure modes, then calibrate
via the sweep. Alternative — only raise the heal threshold — hits the false-heal
cap by giving up recall almost entirely.

## 7. Design

### 7.1 E2E suite (replaces TC-01..03)

| ID | Tag | Scenario | Oracle |
|---|---|---|---|
| TC-01 | smoke | Valid form → Products screen showing the catalogue's first products with their prices | catalogue |
| TC-02 | regression | Empty name → error toast, still on form | exact toast text |
| TC-03 | regression | Gender radios are exclusive; chosen country shows in the spinner | element state |
| TC-04 | regression | Open cart with nothing added → toast, still on Products | exact toast text |
| TC-05 | regression | Add toggles to "ADDED TO CART" and counter increments; tap again removes and counter resets | text + counter |
| TC-06 | regression, data-driven | For each basket in `baskets.json` (incl. items needing scroll, e.g. Jordan 6 Rings, PG 3): cart lists exactly those names and catalogue prices | catalogue |
| TC-07 | regression, data-driven | Same baskets: total equals catalogue sum to the cent | catalogue |
| TC-08 | smoke | Terms dialog opens with title and closes; consent + proceed opens the website | dialog text + activity |

Products are added **by name** (scroll into view), not by index. The catalogue
fixture is the oracle; it is never derived from the app at runtime.

### 7.2 Drift and bug builds

- `v2-drift`: id renames, wrap and the HARD "ADD TO BAG" relabel stay; extend so
  every new page element is touched at least once by easy drift, and the HARD
  case stays the one Level 1 refuses and `/heal` fixes.
- `v3-bug`: keep the toast typo and disabled proceed; add **a mispriced product**
  (e.g. Converse All Star 55 → 65 in smali). New drift op for float constants
  in smali (`replace-smali-float`), unit tested like the others.
- Expected demo outcome: v1 all pass; v2 passes-healed except tests hitting the
  HARD drift (needs-review → fixed by `/heal`); v3 fails exactly the bug tests,
  labelled likely-bug.

### 7.3 Healing engine

Fix in this order, each with a unit test (the two uncommitted tests are the start):
1. Newly added id/content-desc = no evidence; removed one = mismatch.
2. `repeated` fingerprints (list items): require matching row context
   (sibling texts) to heal; otherwise suspect.
3. `remove` false heals: stronger identity requirement when the best candidate
   matches only weak attributes.
4. `rename-id` recall: when text, class, parent and position agree, an id
   rename should heal.
Benchmark mutants cover the new suite's elements. Run the sweep, write the
config with `--write-config`, commit the history file. Gate: false-heal ≤ 2%.
Recall is reported as-is (aim ≥ 60%).

Fingerprints for new elements are learned with `LEARN=1` on v1.

### 7.4 `/heal` agent

`.claude/commands/heal.md`, run locally as `/heal <build>`:
1. Read `reports/<build>/results.json` + `heal-report.json`; pick tests labelled
   `needs-review` / `likely-bug`.
2. For each, reproduce on the emulator with appium-mcp, inspect the screen.
3. Classify with written rules: a value/assertion mismatch or a disabled/hidden
   element is a **bug**; the element present with changed identity is **drift**.
4. Drift → branch `heal/<build>-<date>`, append the locator (`addedFor`) to the
   page object, re-run that spec on the drift build **and v1**, commit only if
   both pass.
5. Bug → `reports/bugs/<build>-<TC>.md`: expected vs actual, steps, screenshot,
   why it is not drift. No code change.
6. Never edits assertions, thresholds, catalogue data or `fingerprints.json`
   by hand.
`reports/bugs/` is un-ignored so bug reports are committed. One real session
(on v2-drift and v3-bug) is committed under `docs/heal-sessions/` with the
transcript and the resulting diff.

### 7.5 CI

`.github/workflows/ci.yml`:
- `checks` (every push/PR): `npm ci`, typecheck, unit tests + coverage, `bench --gate`.
- `e2e` (main + `workflow_dispatch`): Android emulator runner, apktool, build
  drift APKs, run v1 and v2-drift, upload Allure results; publish the Allure
  report to GitHub Pages if it is stable.

### 7.6 README, ADRs, clean-up

- README: what/why, architecture diagram (mermaid), demo summary table, benchmark
  numbers from the latest history file, Allure screenshot of a healed test, the
  `/heal` story with a link to the session, how to run.
- `docs/adr/`: deterministic runtime healing vs LLM; fingerprint scoring;
  apktool drift builds; thresholds from benchmark.
- Remove `bench:device`, the no-op `strip`; make `classifyError` not depend on
  message wording.

## 8. Left to the builder

Exact locator choices, basket contents, mutation details, CI action versions,
the order of work, and whether a demo GIF fits.
