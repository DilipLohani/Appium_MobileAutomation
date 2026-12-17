import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../../src/config/index.js';
import { locatorForNode, parsePageSource } from '../../src/healing/page-source.js';
import { loadHealingConfig } from '../../src/healing/types.js';

const fixture = (name: string) =>
  readFileSync(path.resolve(import.meta.dirname, '../fixtures/handmade', name), 'utf8');

const PKG = 'com.androidsample.generalstore:id/';

describe('parsePageSource', () => {
  const nodes = parsePageSource(fixture('form.xml'));

  it('parses the Shop button with id, numeric bounds and enabled state', () => {
    const btn = nodes.find((n) => n.resourceId === `${PKG}btnLetsShop`);
    expect(btn).toBeDefined();
    expect(btn!.className).toBe('android.widget.Button');
    expect(btn!.text).toBe("Let's  Shop");
    expect(btn!.bounds).toEqual({ x1: 60, y1: 1800, x2: 1020, y2: 1920 });
    expect(btn!.enabled).toBe(true);
    expect(btn!.displayed).toBe(true);
    expect(btn!.parentClass).toBe('android.widget.LinearLayout');
  });

  it('records position among same-class siblings and the siblings texts', () => {
    const male = nodes.find((n) => n.text === 'Male')!;
    const female = nodes.find((n) => n.text === 'Female')!;
    expect(male.siblingIndex).toBe(0);
    expect(female.siblingIndex).toBe(1);
    expect(male.siblingTexts).toContain('Female');
    expect(female.siblingTexts).toContain('Male');
    expect(male.siblingTexts).not.toContain('Male');
  });

  it('leaves text-input values out of sibling texts (they are user data, not screen structure)', () => {
    const xml = `<hierarchy><android.widget.LinearLayout class="android.widget.LinearLayout">
      <android.widget.TextView class="android.widget.TextView" text="Your Name" />
      <android.widget.EditText class="android.widget.EditText" text="Test Shopper" />
      <android.widget.Spinner class="android.widget.Spinner" text="" />
    </android.widget.LinearLayout></hierarchy>`;
    const spinner = parsePageSource(xml).find((n) => n.className === 'android.widget.Spinner')!;
    expect(spinner.siblingTexts).toEqual(['Your Name']);
  });

  it('builds an absolute indexed xpath for each node', () => {
    const female = nodes.find((n) => n.text === 'Female')!;
    expect(female.xpath).toBe(
      '/hierarchy/android.widget.LinearLayout[1]/android.widget.RadioGroup[1]/android.widget.RadioButton[2]',
    );
  });
});

describe('locatorForNode', () => {
  const nodes = parsePageSource(fixture('form.xml'));

  it('prefers a unique resource id', () => {
    const btn = nodes.find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
    expect(locatorForNode(btn, nodes)).toEqual({ using: 'id', value: `${PKG}btnLetsShop` });
  });

  it('falls back to xpath when the node has no unique id or content-desc', () => {
    const blank = nodes.filter((n) => n.className === 'android.view.View')[1]!;
    expect(locatorForNode(blank, nodes)).toEqual({ using: 'xpath', value: blank.xpath });
  });
});

describe('loadHealingConfig', () => {
  it('reads thresholds and weights from config/healing.json', () => {
    const cfg = loadHealingConfig();
    // The thresholds are whatever the sweep picked in the history file the config points at: no hand edits.
    const history = JSON.parse(readFileSync(path.join(REPO_ROOT, cfg.calibratedBy!), 'utf8'));
    expect(cfg.thresholds).toEqual({ heal: history.picked.heal, suspect: history.picked.suspect });
    expect(history.picked.falseHealRate).toBeLessThanOrEqual(history.falseHealCap);
    const sum = Object.values(cfg.weights).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 5);
  });
});
