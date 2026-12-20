# Three-scene demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `npm run demo` plays three short, real scenes (heal, refuse and ask the agent, refuse a bug), each showing what changed in the app, what the framework decided and why.

**Architecture:** The healer already logs every decision to `reports/<build>/heal-report.json`. We make those events carry the evidence a viewer needs (why it refused, the runner-up, element bounds) and save before/after PNGs. A new scene runner runs one test per scene through wdio and prints a narration rendered by a pure function from those files. A new apktool mutation op adds a build label to the v2/v3 apps.

**Tech Stack:** TypeScript (strict), WebdriverIO 9 + Mocha, Appium UiAutomator2, vitest, pngjs, apktool, ffmpeg.

**Spec:** `docs/superpowers/specs/2026-12-20-three-scene-demo-design.md`

## Global Constraints

- Allure is the only report. The narration is console output; PNGs are Allure attachments plus files under `reports/` and `docs/demo/`.
- Never edit assertions, thresholds (`config/healing.json`) or `locators/fingerprints.json` to make a scene work.
- Every number the narration prints is read from the run that just happened (heal-report, results, git), never hard-coded.
- Scene target < 60 s each, whole demo < 4 min (Medium_Phone emulator).
- v1 stays the untouched original APK.
- Demo-only switches must not change the normal suite's behaviour when unset.
- Do not push without asking the owner.

## Review Focus

1. **A scene that doesn't go as scripted** (e.g. scene 1 refuses instead of healing): the narration prints what actually happened, marks the scene `UNEXPECTED`, and `npm run demo` exits 1. It never prints the expected story. → Task 5, test `renders UNEXPECTED when the outcome differs`.
2. **No emulator / no APK**: the demo fails in seconds with a clear message, not a 2-minute Appium timeout. → Task 5, `preflight()` test.
3. **No bug report filed yet** for scene 3: says "no bug report yet — run `/heal v3-bug`" rather than inventing one. → Task 5, test `scene 3 without a bug report`.
4. **`prepare()` wipes `reports/<build>` at the start of every run**: scene 2 runs v2 twice, so the runner must read each run's files before starting the next. → Task 5, runner reads per run; covered by the Task 6 live check.
5. **The footer label covering the cart's bottom Proceed button**: taps must still reach it (the label is not clickable). → Task 3 verification runs TC-08 on v2 and v3.

---

### Task 1: Decisions carry their evidence

Refusals today record the top candidates without saying why they were refused or where they are. Healed events don't record the runner-up.

**Files:**
- Modify: `src/healing/scorer.ts` (`HealDecision`, `decide`)
- Modify: `src/healing/heal-log.ts` (`HealEvent`)
- Modify: `src/healing/finder.ts` (record reason, candidates with bounds; `onRefuse`)
- Test: `tests/unit/scorer.test.ts`, `tests/unit/finder.test.ts`

**Interfaces:**
- Produces:
  - `export type RefuseReason = 'below-threshold' | 'tie' | 'every-label-changed' | 'different-row' | 'no-candidate'` in `scorer.ts`
  - `HealDecision` non-healed variants gain `reason: RefuseReason`; healed gains `runnerUp?: ScoredCandidate`
  - `HealEvent` gains `reason?: RefuseReason`, and `candidates` items become `{ locator: KnownLocator; score: number; bounds: Bounds }`. Healed events now also carry `candidates` (top 3, so `candidates[1]` is the runner-up).
  - `FinderContext.onRefuse?: (e: HealEvent, png: string, nodes: UiNode[]) => Promise<void>`, called with the top candidates' nodes before `ElementNotHealedError` is thrown (not for `no-candidate` with zero nodes).

- [ ] **Step 1: Write failing tests in `tests/unit/scorer.test.ts`**
  - `decide reports tie when the lead is within TIE_MARGIN`: best 0.716, second 0.673, heal 0.6 → `{ kind: 'suspect', reason: 'tie' }`.
  - `decide reports the refuse rule`: best 0.9 with `refuse: 'every-label-changed'` → `reason: 'every-label-changed'`.
  - `decide reports below-threshold`: best 0.5, suspect 0.4, heal 0.6 → `reason: 'below-threshold'`.
  - `decide reports no-candidate on an empty ranking` → `{ kind: 'not-found', reason: 'no-candidate' }`.
  - `decide returns the runner-up when healing`: best 0.85, second 0.41 → `runnerUp.score === 0.41`.
  Precedence when several apply: `refuse` rule, then `tie`, then `below-threshold`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/scorer.test.ts` → the 5 new tests FAIL.
- [ ] **Step 3: Implement** in `scorer.ts`: compute `reason` in `decide()` with the precedence above; keep the existing `kind` logic unchanged.
- [ ] **Step 4: Write failing tests in `tests/unit/finder.test.ts`** (use the existing fake port):
  - `a refusal event carries reason and candidate bounds`: `event.reason === 'tie'` and `event.candidates[0].bounds` equals the node's bounds.
  - `a healed event lists the runner-up`: `event.candidates[1].score` equals the second-ranked score.
  - `onRefuse is called with a screenshot and the top nodes before throwing`.
- [ ] **Step 5: Implement** in `finder.ts`/`heal-log.ts`: `candidateList` adds `bounds: c.node.bounds`; record `reason`; call `ctx.onRefuse` before the throw; healed events get `candidates`.
- [ ] **Step 6: Run** `npm run test:unit && npm run typecheck` → all pass (103 + 8 new).
- [ ] **Step 7: Commit** `feat(healing): decisions record why (reason, runner-up, bounds)`.

### Task 2: Before/after pictures and the failure line

**Files:**
- Modify: `src/wdio/element.ts` (`reportHeal`, new `reportRefusal`, wire `onRefuse`)
- Modify: `src/wdio/allure-results.ts` (`TestOutcome.failure`, `outlineBounds` colour param)
- Modify: `src/wdio/hooks.ts` (`recordTest` stores `failure`)
- Modify: `scripts/capture-fixtures.e2e.ts` (also save `<screen>.png`)
- Create: `tests/fixtures/v1/{form,products,cart}.png` (by re-capture)
- Test: `tests/unit/allure.test.ts`

**Interfaces:**
- Produces:
  - `evidencePath(build: AppBuild, test: string, element: string, kind: 'healed' | 'refused'): string` in `allure-results.ts` → `reports/<build>/evidence/<testId>--<element>--<kind>.png` (element name with `[`/`]`/spaces replaced by `_`).
  - Healed: PNG of the drift screen with the new element boxed in green. Refused: PNG with the top candidates boxed, first red, others amber. Each is attached to Allure and written to `evidencePath`.
  - `TestOutcome.failure?: string`: first line of the error message, max 160 chars, only when the test failed.
  - v1 "before" pictures: `tests/fixtures/v1/<screen>.png`, saved next to each `.xml` by `npm run capture`.
- Consumes: Task 1's `onRefuse` and `candidates[].bounds`.

- [ ] **Step 1: Write failing tests** in `tests/unit/allure.test.ts`: `evidencePath sanitises element names` (`products.addToCart[Converse All Star]` → `products.addToCart_Converse_All_Star_`) and `outlineBounds draws in the given colour` (pixel on the box edge equals the colour passed).
- [ ] **Step 2: Run** `npx vitest run tests/unit/allure.test.ts` → FAIL.
- [ ] **Step 3: Implement** `evidencePath`, the `outlineBounds(png, b, thickness?, rgb?)` colour param (default stays red), `reportRefusal`, file writes, `TestOutcome.failure`.
- [ ] **Step 4: Run** `npm run test:unit && npm run typecheck` → pass.
- [ ] **Step 5: Re-capture v1 fixtures** with the emulator running: `APP_BUILD=v1 npm run capture`. Expected: `git status tests/fixtures/v1` shows new `.png` files and **no** `.xml` changes. If XML changed, stop and report; don't commit changed fixtures.
- [ ] **Step 6: Commit** `feat(evidence): before/after PNGs for heals and refusals; failure line in results`.

### Task 3: Build label on the v2/v3 apps

**Files:**
- Modify: `drift/apply.ts` (new op `add-label`)
- Modify: `drift/mutations/v2-drift.json`, `drift/mutations/v3-bug.json` (append the op)
- Test: `tests/unit/drift-apply.test.ts`

**Interfaces:**
- Produces: mutation `{ op: 'add-label'; layouts: string[]; text: string; note: string }`. Appends, as the last child of each layout's root element, a non-clickable, non-focusable `TextView` with no id: `layout_gravity="top|end"`, 11sp, white text on a 60%-black rounded background, 4dp padding, `elevation` above the app bar, `android:text` = `text`. Throws if a layout is missing. Layouts: `activity_main`, `activity_all_products`, `activity_cart`. Text: `BUILD v2-drift` / `BUILD v3-bug`.
- Why top-end, not a footer: the cart's Proceed button is full width at the bottom; top-end sits over the empty right of the app bar's title. If it covers the cart icon on the products screen, use `bottom|start` with a 72dp bottom margin instead. Decide by looking at the screenshot in Step 6.
- The narration (Task 5) skips `add-label` when listing what changed.

- [ ] **Step 1: Write failing tests**: `add-label appends a TextView as the root's last child` (the fixture layout's root gets one new child with the text, no `android:id`, `android:clickable="false"`) and `add-label throws for a missing layout`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/drift-apply.test.ts` → FAIL.
- [ ] **Step 3: Implement** `add-label` in `applyOne`.
- [ ] **Step 4: Run** `npm run test:unit` → pass.
- [ ] **Step 5: Keep the pre-label evidence**: `cp -r reports/v2-drift reports/v3-bug /private/tmp/<scratchpad>/pre-label/` (v2 from 2026-12-17 after heal: 10/10; v3: 4 likely-bug + 6 pass).
- [ ] **Step 6: Rebuild and check**: `npm run builds`, then `APP_BUILD=v2-drift RETRIES=0 npm run test:e2e` and `APP_BUILD=v3-bug RETRIES=0 npm run test:e2e`. Take one screenshot per screen on v2 to check the label is readable and covers nothing.
  Pass when: every test's label in `results.json` equals the pre-label one, and every healed event's score is within 0.02 of the same element's pre-label score.
  If either fails: remove the op from both mutation JSONs (keep the op and its tests), rebuild, and note in the ledger that the build name goes in the scene title card only.
- [ ] **Step 7: Commit** `feat(drift): add-label op shows the build name in v2/v3 apps`.

### Task 4: Demo switch, and the agent's bug reports

**Files:**
- Create: `src/healing/locators.ts`
- Modify: `src/wdio/element.ts` (use it)
- Test: `tests/unit/locators.test.ts`
- Create (by the agent): `reports/bugs/v3-bug-*.md`, `docs/heal-sessions/2026-12-20-v3-bug.md`

**Interfaces:**
- Produces: `activeLocators(locators: KnownLocator[], build: AppBuild, skipAgentLocators: boolean): KnownLocator[]`: drops locators whose `addedFor === build` when `skipAgentLocators`. `el().get()` passes `process.env.DEMO_SKIP_AGENT_LOCATORS === '1'`.
- Bug reports in the `/heal` format (`.claude/commands/heal.md` §4); the Converse one names TC-06 [scroll-deep].

- [ ] **Step 1: Write failing tests**: `keeps every locator when the switch is off`, `drops only this build's agent locators` (a `v3-bug` one stays when build is `v2-drift`).
- [ ] **Step 2: Run** `npx vitest run tests/unit/locators.test.ts` → FAIL.
- [ ] **Step 3: Implement**, wire into `element.ts`.
- [ ] **Step 4: Run** `npm run test:unit && npm run typecheck` → pass. Live: `APP_BUILD=v2-drift RETRIES=0 DEMO_SKIP_AGENT_LOCATORS=1 TAGS="TC-04" npm run test:e2e` → TC-04 `needs-review`, the heal-report event for `products.cartButton` has `reason: 'tie'`.
- [ ] **Step 5: Commit** `feat(demo): DEMO_SKIP_AGENT_LOCATORS replays a run without the agent's locators`.
- [ ] **Step 6: Run `/heal v3-bug`** (the Level 2 agent session left over from the portfolio plan's Task 8). Expected: three reports (toast typo, Proceed disabled, Converse $65), no page-object change, a session log in `docs/heal-sessions/`. Commit `docs(heal): v3-bug session — 3 bug reports`.

### Task 5: The scene runner

**Files:**
- Create: `scripts/demo-scenes.ts` (scene data)
- Create: `scripts/demo-narrate.ts` (pure rendering)
- Rewrite: `scripts/demo.ts` (runner); move the current one to `scripts/demo-full.ts`
- Modify: `package.json` (`"demo:full": "tsx scripts/demo-full.ts"`)
- Test: `tests/unit/demo-narrate.test.ts`

**Interfaces:**
- Consumes: `HealEvent` (Task 1), `TestOutcome.failure` and `evidencePath` (Task 2), `Mutation` from `drift/apply.ts`, `DEMO_SKIP_AGENT_LOCATORS` (Task 4), `reports/bugs/*.md` (Task 4).
- Produces:
  ```ts
  interface Scene {
    n: 1 | 2 | 3; title: string; build: AppBuild; test: string;           // test = grep tag, e.g. 'TC-01'
    shows: string[];                                                     // mutation `from` values to list under "What changed"
    expect: ResultLabel;                                                 // for the UNEXPECTED check
    replayWithoutAgent?: boolean;                                        // scene 2: run A with the switch, then run B without
  }
  interface SceneRun { outcome: TestOutcome; events: HealEvent[]; seconds: number }
  renderScene(scene: Scene, ctx: {
    mutations: Mutation[]; runs: SceneRun[];
    agentLocators?: { element: string; line: string; commit: string }[]; // scene 2
    bugReport?: { path: string; title: string };                          // scene 3
  }): { text: string; unexpected: boolean }
  preflight(build: AppBuild): string | null                             // error message or null
  ```
- Scenes (copy for the title cards is fixed here):
  1. `The app changed — the test didn't care` · v2-drift · TC-01 · shows `btnLetsShop`, `nameField` · expect `passed-healed`
  2. `Too close to call — so it asked for help` · v2-drift · TC-04 · shows `appbar_btn_cart` · run A expect `needs-review`, run B expect `passed` · `replayWithoutAgent`
  3. `A real bug — it refuses to heal` · v3-bug · `TC-06 \[scroll-deep\]` · shows `55` · expect `likely-bug`
- Narration per scene: title card with build; "What changed" (the mutation notes for `shows`, skipping `add-label`); per decision one line: `healed  form.shopButton  btnLetsShop → btnStartShopping  score 0.85 · next best 0.41` or `refused products.cartButton  best 0.716 vs 0.673 — too close to call (tie)`; the plain-English reason for each `RefuseReason`; for scene 2 the agent's locator line and commit; for scene 3 the failure line and the bug-report title/path; the evidence PNG paths; a verdict line with seconds. Agent locators: read `src/pages/*.page.ts` lines containing `addedFor: '<build>'` for the refused element; commit from `git log -1 --format=%h -S '<value>' -- src/pages`.
- Runner: `preflight` (adb device present, APK exists) → per run `spawnSync('npx', ['wdio','run','wdio.conf.ts'], { env: { APP_BUILD, RETRIES: '0', TAGS, …switch } })` → read `results.json` + `heal-report.json` immediately → render → print. Exit 1 if any scene is `unexpected`.

- [ ] **Step 1: Write failing tests** in `tests/unit/demo-narrate.test.ts` with hand-built events:
  - `scene 1 lists each heal with old → new id, score and next best` (contains `btnLetsShop → btnStartShopping`, `0.85`, `0.41`).
  - `scene 2 shows the tie, then the agent's locator and commit` (contains `0.716`, `0.673`, `toolbarCartButton`, the commit hash).
  - `scene 3 shows the failure line and the bug report`.
  - `scene 3 without a bug report` → contains `run /heal v3-bug`.
  - `renders UNEXPECTED when the outcome differs` → `unexpected === true` and the text contains the actual label.
  - `What changed skips add-label`.
  - `preflight reports a missing device` (inject the adb output).
- [ ] **Step 2: Run** `npx vitest run tests/unit/demo-narrate.test.ts` → FAIL.
- [ ] **Step 3: Implement** `demo-scenes.ts`, `demo-narrate.ts`, the runner, `demo-full.ts`, the script entry. Keep `demo-table.ts` and its tests unchanged (used by `demo:full`).
- [ ] **Step 4: Run** `npm run test:unit && npm run typecheck` → pass.
- [ ] **Step 5: Commit** `feat(demo): three-scene narrated demo; old summary moves to demo:full`.

### Task 6: Live run, timing, README

**Files:**
- Create: `docs/demo/demo.gif`, `docs/demo/scene-{1,2,3}-{before,after}.png`
- Modify: `README.md` (`<!-- DEMO -->`), `CLAUDE.md` (commands table: `demo`, `demo:full`)

- [ ] **Step 1: Live run**: `npm run demo` on the Medium_Phone emulator. Pass when: exit 0, all three scenes as expected, each < 60 s and total < 4 min. If over time, report the per-scene seconds to the owner before changing anything (the 10 s first-locator wait is the known cost; it is not a threshold, but changing it is the owner's call).
- [ ] **Step 2: Owner records** the terminal next to the emulator with Cmd+Shift+5 while running `npm run demo`, then gives the file path.
- [ ] **Step 3: Convert**: `ffmpeg` two-pass palette GIF, 960 px wide, 10 fps, speed up the waits between scenes so it plays in ~60 s; under 10 MB. Save to `docs/demo/demo.gif`.
- [ ] **Step 4: README**: at `<!-- DEMO -->`, the GIF, then a 3-row table (scene · what changed · what it did), with before/after images copied from `tests/fixtures/v1/*.png` + `reports/*/evidence/*.png` into `docs/demo/`.
- [ ] **Step 5: Ledger + commit** `docs: three-scene demo GIF and README`. Do not push.
