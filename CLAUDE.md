# CLAUDE.md

Read `docs/framework.md` first — it is the rulebook for this repo and you must follow it.

## Commands

| Command | What it does |
|---|---|
| `npm run test:unit` | Unit tests (no device) |
| `npm run typecheck` | TypeScript check |
| `npm run builds` | Generate `builds/general-store-{v2-drift,v3-bug}.apk` from `apps/General-Store.apk` |
| `APP_BUILD=v1 npm run test:e2e` | E2E suite on a build (emulator must be running) |
| `APP_BUILD=v1 LEARN=1 npm run test:e2e` | Re-learn baseline fingerprints (v1 only) |
| `npm run demo` | Three narrated scenes: heal, tie + /heal fix, real bug (~3½ min) |
| `npm run demo:full` | Run all builds and print the heal/bug summary |
| `npm run bench` | Healing benchmark (`--sweep --write-config` to calibrate, `--gate` for CI) |
| `npm run bench:diagnose -- wrong` | List benchmark mutants healed wrongly (or `missed`) with evidence |
| `APP_BUILD=v1 npm run capture` | Re-capture page-source fixtures for unit tests and the benchmark |
| `/heal v2-drift` | Level 2 agent: triage a failed run into a heal branch or bug reports |
| `npm run allure` | Generate + open the Allure report |

## Hard rules for agents

- Allure is the only report. Do not add other reporters.
- Never edit assertions or thresholds to make a test pass.
- Never edit `locators/fingerprints.json` by hand.
- To fix UI drift, append a locator to the element's list in the page object (use `/heal`).
- Real bugs get a report in `reports/bugs/`, not a code change.
