# Three-scene demo — design

Date: 2026-12-20 · Status: draft, awaiting owner approval

## Why

Reviewer feedback: `npm run demo` runs the same 10 tests on v1, v2-drift and v3-bug and ends
in a table. It proves the framework works but doesn't show it working: you can't see what changed
in the app or how the framework decided. The owner considers this the project's last chance to
land. The demo has to make the idea obvious in about a minute.

Audience (assumed, owner didn't object): a portfolio reviewer, first through a GIF at the top of the
README, then live on a screen-share in an interview.

## Goals

- One command, `npm run demo`, plays three short scenes, each a single real test on a single build.
- For each scene the viewer sees **what changed** in the app, **what the framework decided**, and
  **why** (the score, the runner-up, the rule that fired).
- Every number on screen comes from that run. Nothing is scripted or replayed from old files.
- The phone shows which build is running (footer label).
- A ~60 s GIF of the run goes at `<!-- DEMO -->` in the README.

## Non-goals

- Replacing the 10-test suite. It stays as the proof, run in CI. The old all-builds summary moves
  to `npm run demo:full`.
- A new report format. Allure stays the only report (hard rule). The narration is console output.
  The before/after screenshots are Allure attachments plus PNGs for the README.

## Anti-goals (would make it a failure even if it runs)

- A scene that fakes its outcome, or shows a number the run didn't produce.
- A scene that is slow or flaky live. Each scene targets < 60 s; the whole demo < 4 min.
- Changing assertions, thresholds or `fingerprints.json` to make a scene look better.

## The three scenes

| # | Title on screen | Build | Test | What happens |
|---|---|---|---|---|
| 1 | The app changed — the test didn't care | v2-drift | TC-01 | The "Let's Shop" button and name field were renamed. Level 1 heals them (e.g. shopButton: `btnLetsShop` → `btnStartShopping`, score ≈ 0.85). Green. |
| 2 | Too close to call — so it asked for help | v2-drift | TC-04 | Run A, without the `/heal` agent's locators: the cart icon is refused (best match 0.716, Back button 0.673, inside the tie margin). Red, "needs review". Then the console shows the one-line diff `/heal` committed (`132e0d5`). Run B, with it: green. |
| 3 | A real bug — it refuses to heal | v3-bug | TC-06 [scroll-deep] | Converse All Star shows $65; the catalogue says $55. No heal, red, "likely bug". The console then points to the bug report the `/heal` agent filed in `reports/bugs/` (Level 2 writes bug reports, not the test run). |

Each scene prints: a title card, what changed (from `drift/mutations/<build>.json`), the test's
progress, the decision lines from `heal-report.json` (element, old → new locator, score,
runner-up, rule), and a one-line verdict. Scene 2's Run A needs a switch that ignores locators
marked `addedFor: <build>`: a demo-only env var. It doesn't affect the normal suite.

Before/after: for each healed or refused element, a v1 screenshot and the drift-build screenshot
with the element's bounds boxed, attached to Allure and saved as PNGs for the README.

## Footer label

The v2-drift and v3-bug builds get a small fixed footer label (`BUILD v2-drift`), added by a new
mutation op in the apktool build. v1 is not used in the demo and stays the untouched original APK.

Risk: the label is text in the page source, and the healer scores sibling text. Check: after adding
it, the full v2-drift and v3-bug suites must give the same verdicts as on 2026-12-17, and scene
scores must not move by more than 0.02. If either fails, drop the in-app label and print the build
in the scene title card instead.

## Approaches considered

- **A. Narrated one-command run — chosen.** Real, cheap, works for both the README GIF and live.
- B. A generated visual HTML page per run — looks best, but too close to a second report.
- C. A tuned Allure report alone — accurate, but the viewer has to dig, which is today's problem.

## Recording

The owner records the terminal next to the emulator with macOS screen capture (Cmd+Shift+5) while
running `npm run demo`. I convert it to an optimised GIF with ffmpeg (installed) and add it to the
README.

## Left to the builder

The console styling, the screenshot highlight style, the exact env var name, and how the scene
runner calls wdio (one spec + grep per scene).
