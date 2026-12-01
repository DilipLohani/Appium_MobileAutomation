import { appPath, getAppBuild } from './src/config/index.js';
import { APP_PACKAGE, allureResultsDir, complete, prepare, recordTest } from './src/wdio/hooks.js';

const build = getAppBuild();
const app = appPath(build); // fails fast with "run npm run builds" if the APK is missing
process.env.HEAL_RUN_ID ??= `${build}-${Date.now()}`;

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: ['./tests/specs/**/*.e2e.ts'],
  maxInstances: 1,
  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': process.env.DEVICE_NAME ?? 'emulator-5554',
      'appium:app': app,
      'appium:autoGrantPermissions': true,
      'appium:newCommandTimeout': 240,
    },
  ],
  logLevel: 'warn',
  waitforTimeout: 10_000,
  connectionRetryTimeout: 120_000,
  services: [['appium', { command: 'appium', args: { port: 4723 } }]],
  framework: 'mocha',
  mochaOpts: {
    ui: 'bdd',
    timeout: 240_000,
    retries: Number(process.env.RETRIES ?? 1),
    ...(process.env.TAGS ? { grep: process.env.TAGS } : {}),
  },
  reporters: [
    'spec',
    ['allure', { outputDir: allureResultsDir(build), disableWebdriverStepsReporting: true, disableMochaHooks: true }],
  ],

  onPrepare: () => prepare(build),
  beforeTest: async (test) => {
    // Every attempt (including Mocha retries) starts from a fresh app on the form screen,
    // so a retry reproduces the original failure instead of failing somewhere else.
    await driver.terminateApp(APP_PACKAGE);
    await driver.activateApp(APP_PACKAGE);
    const { startTest } = await import('./src/wdio/element.js');
    startTest(test.title);
  },
  afterTest: async (test, _ctx, result) => {
    const { healLog } = await import('./src/wdio/element.js');
    await recordTest(build, test.title, result, healLog.forTest(test.title));
  },
  after: async () => {
    const { healLog } = await import('./src/wdio/element.js');
    healLog.write();
  },
  onComplete: () => complete(build),
};
