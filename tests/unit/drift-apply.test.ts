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
});
