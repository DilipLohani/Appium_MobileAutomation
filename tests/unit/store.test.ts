import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LearnOnNonBaselineError, fingerprintFromNode, loadFingerprints, saveFingerprint } from '../../src/healing/store.js';
import { PKG, handmade, node } from './helpers/nodes.js';

const shop = handmade('form.xml').find((n) => n.resourceId === `${PKG}btnLetsShop`)!;
const tmpFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'fp-')), 'fingerprints.json');

describe('fingerprintFromNode', () => {
  it('marks an element as repeated when another node on screen has the same class, id and text', () => {
    const a = node({ resourceId: `${PKG}add`, text: 'ADD', xpath: '/a[1]' });
    const b = node({ resourceId: `${PKG}add`, text: 'ADD', xpath: '/a[2]' });
    const c = node({ resourceId: `${PKG}other`, text: 'X', xpath: '/a[3]' });
    expect(fingerprintFromNode('p.add[0]', a, 'v1', [a, b, c]).repeated).toBe(true);
    expect(fingerprintFromNode('p.other', c, 'v1', [a, b, c]).repeated).toBe(false);
  });
});

describe('fingerprintFromNode with volatile text', () => {
  it('drops the text of an element whose text is a value', () => {
    const total = node({ resourceId: `${PKG}totalAmountLbl`, text: '$ 280.97' });
    const fp = fingerprintFromNode('cart.total', total, 'v1', undefined, { volatileText: true });
    expect(fp.text).toBe('');
    expect(fp.volatileText).toBe(true);
  });
});

describe('fingerprint store', () => {
  it('returns an empty map when the file does not exist', () => {
    expect(loadFingerprints(tmpFile())).toEqual({});
  });

  it('round-trips a fingerprint learned on v1', () => {
    const file = tmpFile();
    const fp = fingerprintFromNode('form.shopButton', shop, 'v1');
    saveFingerprint(fp, { build: 'v1', learn: true, path: file });
    expect(loadFingerprints(file)['form.shopButton']).toEqual(fp);
    expect(fp).not.toHaveProperty('xpath');
    expect(fp.learnedFrom).toBe('v1');
  });

  it('refuses to learn on a non-baseline build and leaves the file untouched', () => {
    const file = tmpFile();
    writeFileSync(file, '{}\n');
    const fp = fingerprintFromNode('form.shopButton', shop, 'v2-drift');
    expect(() => saveFingerprint(fp, { build: 'v2-drift', learn: true, path: file })).toThrow(LearnOnNonBaselineError);
    expect(readFileSync(file, 'utf8')).toBe('{}\n');
  });
});
