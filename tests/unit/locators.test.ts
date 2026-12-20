import { activeLocators } from '../../src/healing/locators.js';
import type { KnownLocator } from '../../src/healing/types.js';

const original: KnownLocator = { using: 'id', value: 'app:id/appbar_btn_cart' };
const forV2: KnownLocator = { using: 'id', value: 'app:id/toolbarCartButton', addedFor: 'v2-drift' };
const forV3: KnownLocator = { using: 'id', value: 'app:id/cartV3', addedFor: 'v3-bug' };

describe('activeLocators', () => {
  it('keeps every locator when the switch is off', () => {
    expect(activeLocators([original, forV2, forV3], 'v2-drift', false)).toEqual([original, forV2, forV3]);
  });

  it("drops only this build's agent locators", () => {
    expect(activeLocators([original, forV2, forV3], 'v2-drift', true)).toEqual([original, forV3]);
  });
});
