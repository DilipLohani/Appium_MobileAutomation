import type { DriverPort } from '../healing/finder.js';
import type { KnownLocator, UiNode } from '../healing/types.js';

export function toSelector(l: KnownLocator): string {
  switch (l.using) {
    case 'id':
      return `android=new UiSelector().resourceId("${l.value}")`;
    case 'accessibility id':
      return `~${l.value}`;
    case '-android uiautomator':
      return `android=${l.value}`;
    case 'xpath':
      return l.value;
  }
}

export const wdioPort: DriverPort<WebdriverIO.Element> = {
  async find(l, timeoutMs) {
    const el = $(toSelector(l));
    try {
      await el.waitForExist({ timeout: timeoutMs });
      return await el.getElement();
    } catch {
      return null;
    }
  },
  pageSource: () => browser.getPageSource(),
  screenshot: () => browser.takeScreenshot(),
  async isUsable(el) {
    return { enabled: await el.isEnabled(), displayed: await el.isDisplayed() };
  },
  async nodeOf(el, nodes: UiNode[]) {
    const [bounds, cls] = await Promise.all([el.getAttribute('bounds'), el.getAttribute('class')]);
    const m = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(bounds ?? '');
    if (!m) return undefined;
    const [x1, y1, x2, y2] = m.slice(1).map(Number);
    return nodes.find(
      (n) => n.className === cls && n.bounds.x1 === x1 && n.bounds.y1 === y1 && n.bounds.x2 === x2 && n.bounds.y2 === y2,
    );
  },
};
