import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HealLog, type HealEvent } from '../../src/healing/heal-log.js';

const ev = (test: string, element: string): HealEvent => ({
  test,
  element,
  build: 'v2-drift',
  decision: 'healed',
  oldLocators: [{ using: 'id', value: 'old' }],
  newLocator: { using: 'id', value: 'new' },
  score: 0.9,
  at: new Date(0).toISOString(),
});

describe('HealLog', () => {
  it('groups events by test', () => {
    const log = new HealLog('v2-drift', 'run-1');
    log.record(ev('TC-01', 'a'));
    log.record(ev('TC-02', 'b'));
    log.record(ev('TC-01', 'c'));
    expect(log.forTest('TC-01').map((e) => e.element)).toEqual(['a', 'c']);
  });

  it('writes JSON and merges with events already written in the same run', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'heal-')), 'heal-report.json');
    const a = new HealLog('v2-drift', 'run-1');
    a.record(ev('TC-01', 'a'));
    a.write(file);
    const b = new HealLog('v2-drift', 'run-1');
    b.record(ev('TC-02', 'b'));
    b.write(file);
    const report = JSON.parse(readFileSync(file, 'utf8'));
    expect(report.runId).toBe('run-1');
    expect(report.events.map((e: HealEvent) => e.element)).toEqual(['a', 'b']);
  });

  it('replaces the file when a new run writes', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'heal-')), 'heal-report.json');
    const a = new HealLog('v2-drift', 'run-1');
    a.record(ev('TC-01', 'a'));
    a.write(file);
    const b = new HealLog('v2-drift', 'run-2');
    b.record(ev('TC-02', 'b'));
    b.write(file);
    expect(JSON.parse(readFileSync(file, 'utf8')).events).toHaveLength(1);
  });
});
