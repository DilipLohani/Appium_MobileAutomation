/** The three demo scenes. Each is one real test on one build; the narration is rendered from its run. */
import type { AppBuild } from '../src/config/index.js';
import type { ResultLabel } from '../src/healing/labels.js';

export interface Scene {
  n: 1 | 2 | 3;
  title: string;
  build: AppBuild;
  /** Test id as results.json writes it, e.g. 'TC-06 [scroll-deep]'. */
  test: string;
  /** Mutation `from` values to list under "What changed". */
  shows: string[];
  /** Elements whose decisions get a line each; other heals are summed up in one line. Empty: all. */
  focus: string[];
  /** Expected label of each run, in order (scene 2 has two runs). */
  expect: ResultLabel[];
  /** Scene 2: run A without the /heal agent's locators, then run B with them. */
  replayWithoutAgent?: boolean;
}

export const SCENES: readonly Scene[] = [
  {
    n: 1,
    title: "The app changed — the test didn't care",
    build: 'v2-drift',
    test: 'TC-01',
    shows: ['btnLetsShop', 'nameField', 'radioFemale'],
    focus: [],
    expect: ['passed-healed'],
  },
  {
    n: 2,
    title: 'Too close to call — so it asked for help',
    build: 'v2-drift',
    test: 'TC-04',
    shows: ['appbar_btn_cart'],
    focus: ['products.cartButton'],
    // Run B still heals the renamed form fields (Level 1, as in scene 1), so it is passed-healed.
    expect: ['needs-review', 'passed-healed'],
    replayWithoutAgent: true,
  },
  {
    n: 3,
    title: 'A real bug — it refuses to heal',
    build: 'v3-bug',
    test: 'TC-06 [scroll-deep]',
    shows: ['55'],
    focus: [],
    expect: ['likely-bug'],
  },
];

/** Mocha grep for a test id: brackets are regex syntax. */
export const grepFor = (test: string): string => test.replace(/[[\]]/g, '\\$&');
