import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { findHealable, type FinderContext } from '../../src/healing/finder.js';
import { HealLog } from '../../src/healing/heal-log.js';
import { ElementNotHealedError, ElementUnusableError } from '../../src/healing/labels.js';
import { parsePageSource } from '../../src/healing/page-source.js';
import { rankCandidates } from '../../src/healing/scorer.js';
import { LearnOnNonBaselineError, fingerprintFromNode, loadFingerprints } from '../../src/healing/store.js';
import { loadHealingConfig, type ElementSpec } from '../../src/healing/types.js';
import { FakePort } from './helpers/fake-port.js';
import { PKG, handmade } from './helpers/nodes.js';

const v1Xml = readFileSync(path.resolve(import.meta.dirname, '../fixtures/handmade/form.xml'), 'utf8');
const shopNode = handmade('form.xml').find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
const spec: ElementSpec = { name: 'form.shopButton', locators: [{ using: 'id', value: `${PKG}btnLetsShop` }] };

function ctx(over: Partial<FinderContext> = {}): FinderContext {
  return {
    build: 'v2-drift',
    learn: false,
    test: 'TC-01',
    config: loadHealingConfig(),
    fingerprints: { 'form.shopButton': fingerprintFromNode('form.shopButton', shopNode, 'v1') },
    log: new HealLog('v2-drift', 'unit'),
    ...over,
  };
}

describe('findHealable', () => {
  it('returns the element from a known locator without logging a heal', async () => {
    const c = ctx({ build: 'v1' });
    const el = await findHealable(new FakePort(v1Xml), spec, c);
    expect(el.resourceId).toBe(`${PKG}btnLetsShop`);
    expect(c.log.forTest('TC-01')).toHaveLength(0);
  });

  it('heals a renamed id, logs the event and calls onHeal', async () => {
    const drifted = v1Xml.replace('id/btnLetsShop', 'id/btnStartShopping');
    const healed: string[] = [];
    const c = ctx({ onHeal: async (e) => void healed.push(e.element) });
    const el = await findHealable(new FakePort(drifted), spec, c);
    expect(el.resourceId).toBe(`${PKG}btnStartShopping`);
    const [event] = c.log.forTest('TC-01');
    expect(event!.decision).toBe('healed');
    expect(event!.newLocator).toEqual({ using: 'id', value: `${PKG}btnStartShopping` });
    expect(event!.score).toBeGreaterThanOrEqual(0.8);
    expect(healed).toEqual(['form.shopButton']);
  });

  it('throws ElementUnusableError when the element is found but disabled', async () => {
    const disabled = v1Xml.replace(/(id\/btnLetsShop" content-desc="" )enabled="true"/, '$1enabled="false"');
    await expect(findHealable(new FakePort(disabled), spec, ctx({ build: 'v1' }))).rejects.toBeInstanceOf(ElementUnusableError);
  });

  it('refuses learn mode on a non-baseline build', async () => {
    await expect(findHealable(new FakePort(v1Xml), spec, ctx({ learn: true }))).rejects.toBeInstanceOf(LearnOnNonBaselineError);
  });

  it('learns the fingerprint on v1 when LEARN is on', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'learn-')), 'fp.json');
    await findHealable(new FakePort(v1Xml), spec, ctx({ build: 'v1', learn: true, fingerprintsPath: file, fingerprints: {} }));
    expect(loadFingerprints(file)['form.shopButton']?.resourceId).toBe(`${PKG}btnLetsShop`);
  });

  it('learns an element once per run, from its first sighting (later state changes do not overwrite it)', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'learn-')), 'fp.json');
    const learned = new Set<string>();
    const port = new FakePort(v1Xml);
    const c = ctx({ build: 'v1', learn: true, fingerprintsPath: file, fingerprints: {}, learnedThisRun: learned });
    await findHealable(port, spec, c);
    port.xml = v1Xml.replace(`text="Let's  Shop"`, 'text="ADDED"');
    await findHealable(port, spec, c);
    expect(loadFingerprints(file)['form.shopButton']?.text).toBe("Let's  Shop");
  });

  it('learns through a relative xpath locator too', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'learn-')), 'fp.json');
    const btnSpec: ElementSpec = { name: 'form.anyButton', locators: [{ using: 'xpath', value: '//android.widget.Button' }] };
    await findHealable(new FakePort(v1Xml), btnSpec, ctx({ build: 'v1', learn: true, fingerprintsPath: file, fingerprints: {} }));
    expect(loadFingerprints(file)['form.anyButton']?.resourceId).toBe(`${PKG}btnLetsShop`);
  });

  it('throws a suspect ElementNotHealedError on an exact tie and logs the candidates', async () => {
    const btn = `<android.widget.Button index="0" class="android.widget.Button" text="Let's  Shop" resource-id="${PKG}btnGo" content-desc="" enabled="true" displayed="true" bounds="[60,1800][1020,1920]" />`;
    const wrap = (inner: string) => `<android.widget.LinearLayout class="android.widget.LinearLayout" text="" resource-id="" content-desc="" bounds="[0,0][1080,2400]">${inner}</android.widget.LinearLayout>`;
    const xml = `<hierarchy>${wrap(btn)}${wrap(btn)}</hierarchy>`;
    const c = ctx();
    const err = await findHealable(new FakePort(xml), spec, c).catch((e) => e);
    expect(err).toBeInstanceOf(ElementNotHealedError);
    expect(err.decision.kind).toBe('suspect');
    expect(c.log.forTest('TC-01')[0]!.candidates!.length).toBeGreaterThanOrEqual(2);
  });

  it('throws not-found when there is no fingerprint to heal from', async () => {
    const drifted = v1Xml.replace('id/btnLetsShop', 'id/other');
    const err = await findHealable(new FakePort(drifted), spec, ctx({ fingerprints: {} })).catch((e) => e);
    expect(err).toBeInstanceOf(ElementNotHealedError);
    expect(err.decision.kind).toBe('not-found');
  });

  describe('decisions carry their evidence', () => {
    const btn = `<android.widget.Button index="0" class="android.widget.Button" text="Let's  Shop" resource-id="${PKG}btnGo" content-desc="" enabled="true" displayed="true" bounds="[60,1800][1020,1920]" />`;
    const wrap = (inner: string) => `<android.widget.LinearLayout class="android.widget.LinearLayout" text="" resource-id="" content-desc="" bounds="[0,0][1080,2400]">${inner}</android.widget.LinearLayout>`;
    const tieXml = `<hierarchy>${wrap(btn)}${wrap(btn)}</hierarchy>`;

    it('a refusal event carries reason and candidate bounds', async () => {
      const c = ctx();
      await findHealable(new FakePort(tieXml), spec, c).catch(() => undefined);
      const [event] = c.log.forTest('TC-01');
      expect(event!.reason).toBe('tie');
      const goNode = parsePageSource(tieXml).find((n) => n.resourceId === `${PKG}btnGo`)!;
      expect(event!.candidates![0]!.bounds).toEqual(goNode.bounds);
    });

    it('a healed event lists the runner-up', async () => {
      const drifted = v1Xml.replace('id/btnLetsShop', 'id/btnStartShopping');
      const c = ctx();
      await findHealable(new FakePort(drifted), spec, c);
      const [event] = c.log.forTest('TC-01');
      const ranked = rankCandidates(c.fingerprints['form.shopButton']!, parsePageSource(drifted), c.config.weights);
      expect(event!.candidates![1]!.score).toBe(ranked[1]!.score);
    });

    it('onRefuse is called with a screenshot and the top nodes before throwing', async () => {
      const calls: { png: string; nodes: number; reason?: string }[] = [];
      const c = ctx({ onRefuse: async (e, png, nodes) => void calls.push({ png, nodes: nodes.length, reason: e.reason }) });
      const err = await findHealable(new FakePort(tieXml), spec, c).catch((e) => e);
      expect(err).toBeInstanceOf(ElementNotHealedError);
      expect(calls).toEqual([{ png: 'cG5n', nodes: 3, reason: 'tie' }]); // top 3: two buttons + a layout
    });

    it('an onRefuse hook that throws does not change the refusal', async () => {
      const c = ctx({ onRefuse: async () => { throw new Error('disk full'); } });
      const err = await findHealable(new FakePort(tieXml), spec, c).catch((e) => e);
      expect(err).toBeInstanceOf(ElementNotHealedError);
    });
  });

  it('an onHeal hook that throws does not fail the heal', async () => {
    const drifted = v1Xml.replace('id/btnLetsShop', 'id/btnStartShopping');
    const c = ctx({ onHeal: async () => { throw new Error('disk full'); } });
    const el = await findHealable(new FakePort(drifted), spec, c);
    expect(el.resourceId).toBe(`${PKG}btnStartShopping`);
    expect(c.log.forTest('TC-01')[0]!.decision).toBe('healed');
  });
});
