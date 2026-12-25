import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { applyMutations } from '../../drift/apply.js';

const fixture = path.resolve(import.meta.dirname, '../fixtures/apktool');
function tree(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'apktool-'));
  cpSync(fixture, dir, { recursive: true });
  return dir;
}
const read = (dir: string, rel: string) => readFileSync(path.join(dir, rel), 'utf8');

describe('applyMutations', () => {
  it('rename-id updates public.xml, ids.xml and every layout reference, without touching similar ids', () => {
    const dir = tree();
    applyMutations(dir, { variant: 't', mutations: [{ op: 'rename-id', from: 'btnProceed', to: 'btnCheckout', note: 'n' }] });
    expect(read(dir, 'res/values/public.xml')).toContain('name="btnCheckout" id="0x7f080027"');
    expect(read(dir, 'res/values/public.xml')).toContain('name="btnProceedLegacy"');
    expect(read(dir, 'res/values/ids.xml')).toContain('name="btnCheckout"');
    expect(read(dir, 'res/layout/activity_cart.xml')).toContain('android:id="@id/btnCheckout"');
    expect(read(dir, 'res/layout/activity_cart.xml')).toContain('android:id="@id/btnProceedLegacy"');
    expect(read(dir, 'res/layout-v22/activity_cart.xml')).toContain('android:id="@+id/btnCheckout"');
  });

  it('rename-id throws when the id does not exist', () => {
    expect(() =>
      applyMutations(tree(), { variant: 't', mutations: [{ op: 'rename-id', from: 'nope', to: 'x', note: 'n' }] }),
    ).toThrow(/nope/);
  });

  it('set-attr overrides an existing attribute and adds a missing one', () => {
    const dir = tree();
    applyMutations(dir, {
      variant: 't',
      mutations: [
        { op: 'set-attr', layout: 'activity_cart', id: 'btnProceed', attr: 'android:text', value: 'Checkout', note: 'n' },
        { op: 'set-attr', layout: 'activity_cart', id: 'btnProceed', attr: 'android:enabled', value: 'false', note: 'n' },
      ],
    });
    const xml = read(dir, 'res/layout/activity_cart.xml');
    expect(xml).toMatch(/android:id="@id\/btnProceed"[^>]*android:text="Checkout"/);
    expect(xml).toMatch(/android:id="@id\/btnProceed"[^>]*android:enabled="false"/);
    expect(xml).toContain('android:text="Legacy"');
  });

  it('wrap nests the element in the given container and keeps its attributes', () => {
    const dir = tree();
    applyMutations(dir, { variant: 't', mutations: [{ op: 'wrap', layout: 'activity_cart', id: 'nameField', with: 'FrameLayout', note: 'n' }] });
    const xml = read(dir, 'res/layout/activity_cart.xml');
    expect(xml).toMatch(/<FrameLayout [^>]*>\s*<EditText android:id="@id\/nameField" android:layout_width="match_parent" android:layout_height="40.0dp" \/>\s*<\/FrameLayout>/);
  });

  it('replace-smali-string changes a const-string literal and throws if absent', () => {
    const dir = tree();
    applyMutations(dir, {
      variant: 't',
      mutations: [{ op: 'replace-smali-string', from: 'Please enter your name', to: 'Name is required', note: 'n' }],
    });
    expect(read(dir, 'smali/com/x/Main.smali')).toContain('const-string v1, "Name is required"');
    expect(() =>
      applyMutations(dir, { variant: 't', mutations: [{ op: 'replace-smali-string', from: 'missing', to: 'x', note: 'n' }] }),
    ).toThrow(/missing/);
  });

  it('replace-smali-float rewrites a float constant (bits and comment)', () => {
    const dir = tree();
    applyMutations(dir, {
      variant: 't',
      mutations: [
        { op: 'replace-smali-float', from: 55, to: 65, note: 'n' },
        { op: 'replace-smali-float', from: 160.97, to: 161.5, note: 'n' },
      ],
    });
    const smali = read(dir, 'smali/com/x/Main.smali');
    expect(smali).toContain('const/high16 v6, 0x42820000    # 65.0f');
    expect(smali).toContain('const v5, 0x43218000    # 161.5f');
    expect(smali).not.toContain('# 55.0f');
  });

  it('replace-smali-float throws when the value is absent or ambiguous', () => {
    const run = (from: number) => () =>
      applyMutations(tree(), { variant: 't', mutations: [{ op: 'replace-smali-float', from, to: 1, note: 'n' }] });
    expect(run(99)).toThrow(/not found/);
    expect(run(110)).toThrow(/2 places/);
  });

  it('add-label appends a TextView as the root\'s last child', () => {
    const dir = tree();
    applyMutations(dir, { variant: 't', mutations: [{ op: 'add-label', layouts: ['activity_cart'], text: 'BUILD v2-drift', note: 'label' }] });
    const xml = read(dir, 'res/layout/activity_cart.xml');
    const label = /<TextView[^>]*android:text="BUILD v2-drift"[^>]*\/>\s*<\/LinearLayout>\s*$/.exec(xml);
    expect(label).not.toBeNull();
    expect(label![0]).not.toContain('android:id');
    expect(label![0]).toContain('android:clickable="false"');
    expect(label![0]).toContain('android:focusable="false"');
    expect(xml.match(/<TextView/g)).toHaveLength(1);
  });

  it('add-label throws for a missing layout', () => {
    expect(() =>
      applyMutations(tree(), { variant: 't', mutations: [{ op: 'add-label', layouts: ['activity_cart', 'nope'], text: 'X', note: 'n' }] }),
    ).toThrow(/add-label: layout "nope" not found/);
  });
});

