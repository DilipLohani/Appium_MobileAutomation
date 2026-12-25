---
description: Level 2 healing — triage a failed run on a drift/bug build into a heal branch (UI drift) or bug reports (real defects)
argument-hint: <build>   (v2-drift | v3-bug)
---

# /heal $ARGUMENTS

You are the Level 2 healer for this repo. Level 1 (the deterministic healer in
`src/healing/`) already ran during the suite and refused anything it was not
confident about. Your job is to look at what it refused and decide, with
evidence, whether each failure is **UI drift** (the test must learn the new UI)
or a **real bug** (the app is wrong; the test must keep failing).

Read `docs/framework.md` first. Its rules bind you. In particular you must never:

- edit an assertion, an expected value, `tests/data/*.json`, or a threshold in `config/healing.json`;
- edit `locators/fingerprints.json` by hand;
- replace or delete an existing locator (locators are **appended**);
- turn a failing test green by changing what it checks.

If a fix would need any of these, it is not drift. Write a bug report instead.

## 0. Inputs

Build: `$ARGUMENTS`. If it is empty or not `v2-drift` / `v3-bug`, stop and ask.

1. If `reports/$ARGUMENTS/results.json` does not exist, run the suite first:
   `APP_BUILD=$ARGUMENTS npm run test:e2e` (the emulator must be running; a red run is expected).
2. Read `reports/$ARGUMENTS/results.json` (one label per test) and
   `reports/$ARGUMENTS/heal-report.json` (every Level 1 decision, with candidates and scores).
3. Work only on tests labelled `needs-review` or `likely-bug`. Group tests that fail
   on the same element: decide once per element.

Start a session log now (`docs/heal-sessions/<YYYY-MM-DD>-$ARGUMENTS.md`). Record every
command you run, what you observed, and each decision with its reason, as you go.

## 1. Reproduce and look

For each failing element or assertion:

1. Re-run just that test to see the failure fresh:
   `APP_BUILD=$ARGUMENTS RETRIES=0 TAGS="<TC-id>" npm run test:e2e`.
   This also installs the right build, so do it before inspecting anything.
2. Check that the installed build is the one you are triaging. All builds share a version
   number, so Appium will not replace one with another under `noReset`:
   compare `adb shell md5sum $(adb shell pm path com.androidsample.generalstore | cut -d: -f2)`
   with the checksum of `builds/general-store-$ARGUMENTS.apk`. If they differ, go back to step 1.
3. Inspect the live screen with the **appium** MCP server: `select_device` (Android,
   emulator), then create a session with `appium:appPackage` = `com.androidsample.generalstore`,
   `appium:appActivity` = `.SplashActivity`, `appium:appWaitActivity` = `*`, `appium:noReset` true
   and `appium:forceAppLaunch` true (no `appium:app`). Drive to the failing screen using the
   steps in the test, then `appium_get_page_source` and `appium_screenshot`. Use the element once
   to confirm it still does its job. Close the session when done (the suite needs the device).
4. Compare with the v1 baseline: `locators/fingerprints.json` (the element as learned)
   and `tests/fixtures/v1/*.xml`.

## 2. Decide: drift or bug

It is a **bug** when any of these hold:

- An assertion failed on a value: toast text, product name, price, total, counter,
  dialog title (labels `likely-bug`). The value is what the user sees; changing it is a product change
  that needs a human, never a test edit.
- The element exists and is the right one, but is disabled or hidden (`ElementUnusableError`).
- The element the test needs is gone and nothing on screen does its job.

It is **drift** when all of these hold:

- The element is still on screen and still does the same job (same screen, same row
  or neighbours, same role), but its id, label or structure changed.
- Using it lets the test's **unchanged** assertions pass.
- You can point to it with a locator that is unique on the screen.

When unsure, it is a bug report with "needs product decision" in the summary. Never guess green.

## 3. Drift → heal branch

1. `git switch -c heal/$ARGUMENTS-<YYYY-MM-DD>` from the current branch.
2. In the page object under `src/pages/`, **append** one locator to the element's
   `el(...)` list with `addedFor: '$ARGUMENTS'`. Locator priority: resource id →
   accessibility id → UiAutomator → xpath. For per-row elements, keep the row scope
   (product name) in the locator.
3. Prove it, and do not commit unless both pass:
   - `APP_BUILD=$ARGUMENTS RETRIES=0 npm run test:e2e`: the tests you healed now pass.
   - `APP_BUILD=v1 RETRIES=0 npm run test:e2e`: the baseline still passes (the old locator still comes first).
   - `npm run typecheck && npm run test:unit`.
4. Commit: `heal($ARGUMENTS): <element> → <new locator>`. Body: the evidence (old vs new
   attributes, why it is the same element, Level 1's score and why it refused).

## 4. Bug → report

Write `reports/bugs/$ARGUMENTS-<TC-id>.md` (one per distinct defect; list every affected test):

```markdown
# <one-line summary>

- Build: $ARGUMENTS · Tests: TC-.. · Severity: <blocker|major|minor> · Found by: /heal
## Expected
<from the test and tests/data, with the source of truth>
## Actual
<what the app shows, exact text/values>
## Steps to reproduce
1. …
## Evidence
<screenshot path, page-source excerpt, heal-report entry>
## Why this is not drift
<the rule from §2 that applies>
```

Commit the reports on the current branch: `bug($ARGUMENTS): <summary>`.

## 5. Finish

Re-run the build once more and record the final label table in the session log.
Summarise for the user: what was healed (with the branch name), which bug reports were
written, and anything you could not decide. Do not merge or push.
