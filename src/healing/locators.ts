import type { AppBuild } from '../config/index.js';
import type { KnownLocator } from './types.js';

/**
 * The locators to try on `build`. With `skipAgentLocators` (demo only: DEMO_SKIP_AGENT_LOCATORS=1)
 * the ones the /heal agent appended for this build are left out, to replay the run before its fix.
 */
export function activeLocators(locators: KnownLocator[], build: AppBuild, skipAgentLocators: boolean): KnownLocator[] {
  return skipAgentLocators ? locators.filter((l) => l.addedFor !== build) : locators;
}
