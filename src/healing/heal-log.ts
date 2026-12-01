import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, type AppBuild } from '../config/index.js';
import type { HealDecision } from './scorer.js';
import type { Attr, KnownLocator } from './types.js';

export interface HealEvent {
  test: string;
  element: string;
  build: AppBuild;
  decision: HealDecision['kind'];
  oldLocators: KnownLocator[];
  newLocator?: KnownLocator;
  score?: number;
  evidence?: Partial<Record<Attr, number>>;
  candidates?: { locator: KnownLocator; score: number }[];
  screenshot?: string;
  at: string;
}

interface HealReport {
  runId: string;
  build: AppBuild;
  events: HealEvent[];
}

export function healReportPath(build: AppBuild): string {
  return path.join(REPO_ROOT, 'reports', build, 'heal-report.json');
}

export class HealLog {
  private readonly events: HealEvent[] = [];

  constructor(
    readonly build: AppBuild,
    readonly runId: string = process.env.HEAL_RUN_ID ?? 'local',
  ) {}

  record(e: HealEvent): void {
    this.events.push(e);
  }

  forTest(test: string): HealEvent[] {
    return this.events.filter((e) => e.test === test);
  }

  write(file: string = healReportPath(this.build)): void {
    let existing: HealEvent[] = [];
    if (existsSync(file)) {
      const prev = JSON.parse(readFileSync(file, 'utf8')) as HealReport;
      if (prev.runId === this.runId) existing = prev.events;
    }
    const report: HealReport = { runId: this.runId, build: this.build, events: [...existing, ...this.events] };
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    this.events.length = 0;
  }
}
