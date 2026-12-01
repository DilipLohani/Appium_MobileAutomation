import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { appPath, getAppBuild } from '../../src/config/index.js';

const repoRoot = path.resolve(import.meta.dirname, '../..');

describe('getAppBuild', () => {
  it('defaults to v1 when APP_BUILD is unset', () => {
    expect(getAppBuild({})).toBe('v1');
  });

  it('rejects unknown builds and lists the valid ones', () => {
    expect(() => getAppBuild({ APP_BUILD: 'v9' })).toThrow(/v1, v2-drift, v3-bug/);
  });
});

describe('appPath', () => {
  it('points v1 at the original APK in apps/', () => {
    expect(appPath('v1', repoRoot)).toMatch(/apps[/\\]General-Store\.apk$/);
  });

  it('tells the user to run npm run builds when a drift APK is missing', () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'nobuilds-'));
    expect(() => appPath('v2-drift', empty)).toThrow(/npm run builds/);
  });
});
