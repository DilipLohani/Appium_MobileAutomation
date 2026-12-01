# Automation Framework – Authoritative Definition

## 1. Purpose

Single source of truth for building, extending and validating this mobile
automation framework. **Humans and AI agents must follow this file exactly.
Any deviation is a framework violation.**

## 2. Core Principles

- Tests express intent; the framework handles mechanics (finding, waiting, healing).
- Healing applies only to *finding an element*. **Assertions are never healed.**
- Every heal is visible: recorded with evidence and shown in Allure.
- Drift and bugs are different outcomes; the framework must never turn a bug green.
- Numbers over claims: healing thresholds come from the benchmark, not guesses.

## 3. Technology Stack (Locked)

- Node.js 20 LTS, TypeScript (strict)
- WebdriverIO 9 + Mocha, Appium 3 + UiAutomator2
- Allure (the **only** human-facing report)
- Vitest for unit tests and the benchmark (no device)
- apktool + Android build-tools for drift builds

Disallowed: Extent reports, TestNG/Java, any second HTML report, `browser.pause`
/ `Thread.sleep`-style hard waits, LLM calls at test runtime.

## 4. Layout

| Path | Purpose |
|---|---|
| `src/healing/` | Pure healing engine (no WebdriverIO imports) |
| `src/wdio/` | WebdriverIO adapter: driver port, `el()`, hooks, Allure |
| `src/pages/` | Page objects: element specs + actions. **No assertions.** |
| `src/flows/` | Business flows composed from pages |
| `tests/specs/` | E2E specs. **No locators.** |
| `tests/unit/` | Unit tests (no device) |
| `locators/fingerprints.json` | Baseline fingerprints learned on v1 |
| `config/healing.json` | Thresholds + weights (thresholds set by the benchmark) |
| `drift/` | Declarative APK mutations for v2-drift / v3-bug |
| `benchmark/` | Mutation benchmark + history |

## 5. Rules

1. Page objects declare every element with `el(name, locators[])`; `name` is
   `<page>.<element>` (e.g. `cart.proceedButton`).
2. Locator priority: resource id → accessibility id → UiAutomator → xpath (last resort).
3. Known locators are **appended**, never replaced, so every known build keeps passing.
4. `locators/fingerprints.json` changes only via `LEARN=1` on `APP_BUILD=v1`
   or through the `/heal` agent.
5. Thresholds in `config/healing.json` change only via `npm run bench -- --sweep --write-config`.
6. No hard waits; use WebdriverIO waits.
7. Test names: `@smoke TC-01: <scenario>` / `@regression TC-03: <scenario>`;
   `@known-defect` for tests expected to fail until a product fix.
8. Values read for assertions (toast text, totals) are read directly, not via healing.
9. Generated APKs are never committed; only `drift/mutations/*.json`.
10. No personal data in test data, reports committed to the repo, or heal sessions.
