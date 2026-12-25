# Self-healing mobile automation that knows drift from bugs

[![CI](https://github.com/DilipLohani/Appium_MobileAutomation/actions/workflows/ci.yml/badge.svg)](https://github.com/DilipLohani/Appium_MobileAutomation/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![WebdriverIO](https://img.shields.io/badge/WebdriverIO-9-EA5906?logo=webdriverio&logoColor=white)
![Appium](https://img.shields.io/badge/Appium-3%20·%20UiAutomator2-662CB6?logo=appium&logoColor=white)
![Allure](https://img.shields.io/badge/report-Allure-orange)

When an app's UI changes, most test suites go red, and someone spends a morning
fixing locators. "Self-healing" tools make that go away, but often hide real
bugs along the way: the test quietly clicks *something* and goes green.

This project heals **UI drift** and refuses to heal **bugs**. It proves it on
real modified builds of the app and puts numbers on it.

![npm run demo: three real runs on the emulator, sped up 4×](docs/demo/demo.gif)

`npm run demo` plays three real runs on the emulator (about 3½ minutes; the GIF is sped up 4×).
Every number it prints is read from that run's report. The GIF shows commit `132e0d5` under its earlier ID, `6c263ab`.

| Scene | What changed in the app | What the framework did | Before (v1) | After |
|---|---|---|---|---|
| 1 · The app changed, the test didn't care | v2-drift renames the form's name field, gender radio and submit button ids | Healed all three (e.g. `btnLetsShop → btnStartShopping`, score 0.85 vs next best 0.42); test passed | <img src="docs/demo/scene-1-before.png" width="180"> | <img src="docs/demo/scene-1-after.png" width="180"> |
| 2 · Too close to call, so it asked for help | v2-drift renames the top-bar cart icon (`appbar_btn_cart → toolbarCartButton`), an icon with no text | Refused: 0.716 vs 0.673 for the Back button is a tie. The `/heal` agent appended the new locator (commit `132e0d5`); the rerun passes | <img src="docs/demo/scene-2-before.png" width="180"> | <img src="docs/demo/scene-2-after.png" width="180"> |
| 3 · A real bug, so it refuses to heal | v3-bug prices Converse All Star at $65 (catalogue: $55) | Nothing to heal; the price check fails and the run is labelled likely-bug, with [a bug report](reports/bugs/v3-bug-TC-06.md) | Converse All Star at $55.0 | <img src="docs/demo/scene-3-after.png" width="180"> |

In scene 2 the red box is the element it would have picked and the amber boxes are the runners-up.

## How it works

```mermaid
flowchart LR
  subgraph Suite["E2E suite (WebdriverIO + Mocha)"]
    S[specs<br/>assertions only] --> F[flows] --> P["page objects<br/>el(name, locators)"]
  end
  P --> L1{"Level 1 healer<br/>(deterministic)"}
  L1 -- "known locator works" --> OK[element]
  L1 -- "fingerprint score ≥ heal<br/>and clear lead" --> H[healed element<br/>+ evidence in Allure]
  L1 -- "below threshold" --> R[test fails:<br/>needs review / likely bug]
  R --> L2["/heal agent<br/>(Claude Code + appium-mcp, local)"]
  L2 -- drift --> B[heal branch:<br/>appended locator, proven on v1 + drift]
  L2 -- bug --> BR[reports/bugs/*.md]
  FP[(fingerprints<br/>learned on v1)] --> L1
  BM["benchmark<br/>(seeded UI mutations)"] -- calibrates --> CFG[(heal thresholds)] --> L1
```

- **Level 1, at runtime, with no AI.** Every element is declared with its known
  locators. If none works, the healer scores every node on screen against the
  element's *fingerprint*, learned on the baseline build: id, text, content-desc,
  class, position, parent and neighbours. It heals only above a calibrated threshold
  with a clear lead, and attaches the evidence (scores per attribute, a screenshot
  with the element outlined) to the Allure report. Below the threshold the test fails.
- **Assertions are never healed.** Values the test checks (toast texts, names,
  prices, totals, counters) are read directly and compared with test data, never
  with what the app shows at runtime.
- **Level 2, offline:** [`/heal`](.claude/commands/heal.md) is a Claude Code
  command. It takes what Level 1 refused, inspects the live screen through appium-mcp,
  and either appends a locator on a `heal/…` branch (proved on the drift build
  *and* v1) or writes a bug report. It never edits an assertion, test data or a threshold.
- **Results are labelled, not just pass/fail:** `passed`, `passed (healed)`,
  `flaky` (passed on retry), `likely bug`, `needs review`.

## Proof: three builds of the same app

The app is the public General-Store practice APK. [`drift/`](drift) turns it into two
more builds with apktool. No source code is needed, and only the mutation specs are committed:

| Build | What changed |
|---|---|
| `v1` | The original app (baseline; fingerprints are learned here) |
| `v2-drift` | **UI drift only:** 7 ids renamed, the total label wrapped in a new container, and the add-to-cart button's id **and** label changed ("ADD TO BAG"): [v2-drift.json](drift/mutations/v2-drift.json) |
| `v3-bug` | **Real bugs:** a typo in the validation toast, checkout button disabled, one product mispriced ($65 instead of $55): [v3-bug.json](drift/mutations/v3-bug.json) |

Results of the full suite with retries off:

| Test | `v1` | `v2-drift`, Level 1 only | `v2-drift`, after `/heal` | `v3-bug` |
|---|---|---|---|---|
| TC-01 | pass | healed | healed | pass |
| TC-02 [empty] | pass | healed | healed | **likely bug** |
| TC-02 [whitespace] | pass | healed | healed | **likely bug** |
| TC-03 | pass | healed | healed | pass |
| TC-04 | pass | needs review | healed | pass |
| TC-05 | pass | needs review | healed | pass |
| TC-06 [two-classics] | pass | needs review | healed | pass |
| TC-06 [scroll-deep] | pass | needs review | healed | **likely bug** |
| TC-06 [lebron-pg3] | pass | needs review | healed | pass |
| TC-08 | pass | needs review | healed | **likely bug** |

- **No bug went green.** All three `v3-bug` defects were caught, with 0 heals on that build.
- **Two elements caused all six reviews:** the cart icon (a tie with Back) and the add button (id and label both
  changed). `/heal` confirmed both as drift and appended one locator each.
- **Still "healed" after `/heal`:** those tests also use the renamed form fields, which Level 1 heals on every run.

Session logs: [v2-drift](docs/heal-sessions/2026-12-17-v2-drift.md), [v3-bug](docs/heal-sessions/2026-12-20-v3-bug.md).

## Healing benchmark

Claims about healing are cheap, so the healer is measured. `npm run bench` takes the
captured v1 screens and generates seeded mutations of each element: rename id,
change text, change content-desc, change class, wrap in a container, move, swap
with a sibling, remove. Each mutant has a known right answer (where the element
went, or "gone"). The benchmark counts correct heals, **wrong heals** (the
dangerous kind) and refusals.

| Seed | Mutants | Heal precision | Recall | False-heal rate (cap 2%) |
|---|---|---|---|---|
| 42 (calibration) | 3000 | 98.4% | 84.5% | 1.2% |
| 7 (held out) | 3000 | 98.4% | 83.2% | 1.2% |

Of the 3000 calibration mutants, 2177 were healed correctly, 409 were correctly refused (the element was gone),
378 were missed and 36 were healed wrongly. All 36 are the same mix-up: Back picked instead of the cart icon,
two text-free icons in the same bar. Source:
[`benchmark/history/2026-12-17-4af037d-seed42.json`](benchmark/history/2026-12-17-4af037d-seed42.json).

Thresholds are not hand-picked: `npm run bench -- --sweep --write-config` chooses
the highest-recall threshold whose false-heal rate stays ≤ 2%. A second, held-out
seed shows the numbers are not tuned to one sample, and CI fails if the committed
config breaks the cap ([ADR 0004](docs/adr/0004-thresholds-from-benchmark.md)).
`npm run bench:diagnose -- wrong` lists every wrong heal with its per-attribute evidence.
That's how the list-item and value-text rules in [ADR 0002](docs/adr/0002-fingerprint-scoring.md) came about.

## Test suite

Expected values come from [`tests/data/catalogue.json`](tests/data/catalogue.json),
the app's 10 products and prices, never from the screen.

| ID | Scenario |
|---|---|
| TC-01 | A valid form opens Products, showing catalogue items and prices in order |
| TC-02 [empty, whitespace] | No name → "Please enter your name", stays on the form |
| TC-03 | Gender options are exclusive; the chosen country is shown |
| TC-04 | Opening an empty cart → "Please add some product at first" |
| TC-05 | Add toggles to "ADDED TO CART" and the counter to 1; tapping again removes it |
| TC-06 [3 baskets] | The cart lists exactly the chosen products at catalogue prices, including ones you have to scroll to, and the total equals their sum to the cent |
| TC-08 | The terms dialog opens and closes; consent + proceed opens the website |

TC-07 was merged into TC-06 (same basket, same steps); its ID is not reused.

The behaviour the tests rely on was observed on the app first; see [docs/app-map.md](docs/app-map.md).

## Run it

Needs Node 20, Java 17, Android SDK (emulator + build-tools), Appium 3 with the
UiAutomator2 driver, and `apktool` (`brew install apktool`).

```bash
npm ci
npm run test:unit                      # 139 unit tests, no device
npm run bench -- --gate                # healing benchmark, no device

npm run builds                         # make builds/general-store-{v2-drift,v3-bug}.apk
APP_BUILD=v1 npm run test:e2e          # emulator running (DEVICE_NAME, default emulator-5554)
npm run demo                           # the three narrated scenes above (~3½ min)
npm run demo:full                      # v1, v2-drift, v3-bug full suites + summary table
npm run allure -- v2-drift             # open the Allure report for a build
```

Then, in Claude Code, run `/heal v2-drift` or `/heal v3-bug`.

## Repository layout

| Path | What |
|---|---|
| `src/healing/` | The healing engine: fingerprints, similarity, scorer, finder (no WebdriverIO imports) |
| `src/wdio/` | WebdriverIO adapter, `el()`, hooks, Allure labels and evidence |
| `src/pages/`, `src/flows/` | Page objects (no assertions) and business flows |
| `tests/specs/`, `tests/data/` | E2E specs (no locators) and test data / oracle |
| `tests/unit/`, `tests/fixtures/` | Unit tests and captured page sources |
| `drift/`, `scripts/make-drift-builds.sh` | Drift/bug build pipeline |
| `benchmark/` | Mutation benchmark, sweep and history |
| `.claude/commands/heal.md` | The `/heal` agent |
| `docs/framework.md` | The rulebook humans and agents follow |
| `docs/adr/`, `docs/heal-sessions/`, `reports/bugs/` | Decisions, agent session logs, bug reports |

## Design decisions

- [0001 Deterministic runtime healing, AI only offline](docs/adr/0001-deterministic-runtime-healing.md)
- [0002 Weighted attribute fingerprints](docs/adr/0002-fingerprint-scoring.md)
- [0003 Real drift builds from the original APK](docs/adr/0003-apktool-drift-builds.md)
- [0004 Thresholds come from the benchmark](docs/adr/0004-thresholds-from-benchmark.md)
