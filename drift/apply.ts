/**
 * Applies declarative mutations to an apktool-decoded APK tree, producing controlled
 * "UI drift" or "real bug" variants of the app. Used by scripts/make-drift-builds.sh
 * and the on-device benchmark.
 *
 * CLI: tsx drift/apply.ts <decoded-dir> <mutations.json>
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type Mutation =
  | { op: 'rename-id'; from: string; to: string; note: string }
  | { op: 'set-attr'; layout: string; id: string; attr: string; value: string; note: string }
  | { op: 'wrap'; layout: string; id: string; with: string; note: string }
  | { op: 'replace-smali-string'; from: string; to: string; note: string }
  | { op: 'replace-smali-float'; from: number; to: number; note: string }
  /** Demo only: a small read-only label naming the build, on top of each listed screen. */
  | { op: 'add-label'; layouts: string[]; text: string; note: string };

export interface MutationSpec {
  variant: string;
  mutations: Mutation[];
}

export interface AppliedReport {
  variant: string;
  applied: { op: Mutation['op']; note: string; files: string[] }[];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function walk(dir: string, filter: (file: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full, filter) : filter(full) ? [full] : [];
  });
}

function layoutDirs(root: string): string[] {
  const res = path.join(root, 'res');
  return readdirSync(res)
    .filter((d) => d === 'layout' || d.startsWith('layout-'))
    .map((d) => path.join(res, d));
}

function smaliFiles(root: string): string[] {
  return readdirSync(root)
    .filter((d) => d.startsWith('smali'))
    .flatMap((d) => walk(path.join(root, d), (x) => x.endsWith('.smali')));
}

/** IEEE-754 single-precision bits of `n`, as an unsigned int. */
function floatBits(n: number): number {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, n);
  return view.getUint32(0);
}

/** Java's Float.toString for the values used here ("55.0", "160.97"); smali writes it as a comment. */
const javaFloat = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** Replace in a file; returns true if anything changed. */
function edit(file: string, fn: (text: string) => string): boolean {
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) writeFileSync(file, after);
  return after !== before;
}

function layoutFiles(root: string, layout: string): string[] {
  return layoutDirs(root)
    .map((d) => path.join(d, `${layout}.xml`))
    .filter((f) => existsSync(f));
}

/** Locate the element carrying android:id="@id/<id>" (or @+id) and return its [start, end) span. */
function elementSpan(xml: string, id: string): [number, number] | null {
  const idMatch = new RegExp(`android:id="@\\+?id/${escapeRe(id)}"`).exec(xml);
  if (!idMatch) return null;
  const start = xml.lastIndexOf('<', idMatch.index);
  const tag = /^<([\w.]+)/.exec(xml.slice(start))![1]!;
  const openEnd = xml.indexOf('>', idMatch.index);
  if (xml[openEnd - 1] === '/') return [start, openEnd + 1];
  const tagRe = new RegExp(`<${escapeRe(tag)}[\\s>]|</${escapeRe(tag)}>`, 'g');
  tagRe.lastIndex = openEnd + 1;
  let depth = 1;
  for (let m = tagRe.exec(xml); m; m = tagRe.exec(xml)) {
    if (m[0].startsWith('</')) depth--;
    else if (!/\/>$/.test(xml.slice(m.index, xml.indexOf('>', m.index) + 1))) depth++;
    if (depth === 0) return [start, m.index + m[0].length];
  }
  throw new Error(`Unclosed <${tag}> for id ${id}`);
}

/**
 * The build label: no id, not clickable or focusable. Centred, hanging from the app bar's bottom
 * edge, below the title: top-right covered the products screen's cart icon, and bottom-left covered
 * the cart's Proceed button. At rest it sits over empty space on every screen.
 */
const buildLabel = (text: string) =>
  `<TextView android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_gravity="top|center_horizontal"` +
  ` android:layout_marginTop="44.0dp" android:padding="4.0dp" android:elevation="16.0dp"` +
  ` android:background="#99000000" android:textColor="#ffffffff" android:textSize="11.0sp"` +
  ` android:clickable="false" android:focusable="false" android:text="${text}" />`;

/** Inserts `child` as the last child of the document's root element. */
function appendToRoot(xml: string, child: string): string {
  const root = /<([\w.]+)[\s>]/.exec(xml.replace(/^<\?xml[^>]*\?>/, ''))?.[1];
  const close = root ? xml.lastIndexOf(`</${root}>`) : -1;
  if (close < 0) throw new Error('add-label: layout root has no closing tag');
  return `${xml.slice(0, close)}    ${child}\n${xml.slice(close)}`;
}

function applyOne(root: string, m: Mutation): string[] {
  const changed: string[] = [];
  switch (m.op) {
    case 'rename-id': {
      // public.xml: <public type="id" name="X" .../>; ids.xml (apktool): <id name="X" /> or <item type="id" name="X" />
      const nameRe = new RegExp(`((?:type="id"|<id) name=")${escapeRe(m.from)}(")`, 'g');
      const refRe = new RegExp(`(@\\+?id/)${escapeRe(m.from)}(")`, 'g');
      for (const f of [path.join(root, 'res/values/public.xml'), path.join(root, 'res/values/ids.xml')]) {
        if (existsSync(f) && edit(f, (t) => t.replace(nameRe, `$1${m.to}$2`))) changed.push(f);
      }
      if (!changed.some((f) => f.endsWith('public.xml'))) throw new Error(`rename-id: id "${m.from}" not found in public.xml`);
      for (const f of layoutDirs(root).flatMap((d) => walk(d, (x) => x.endsWith('.xml')))) {
        if (edit(f, (t) => t.replace(refRe, `$1${m.to}$2`))) changed.push(f);
      }
      return changed;
    }
    case 'set-attr': {
      for (const f of layoutFiles(root, m.layout)) {
        const ok = edit(f, (xml) => {
          const span = elementSpan(xml, m.id);
          if (!span) return xml;
          const openEnd = xml.indexOf('>', span[0]);
          const open = xml.slice(span[0], openEnd + 1);
          const attrRe = new RegExp(`${escapeRe(m.attr)}="[^"]*"`);
          const selfClosing = open.endsWith('/>');
          const updated = attrRe.test(open)
            ? open.replace(attrRe, `${m.attr}="${m.value}"`)
            : open.replace(selfClosing ? /\s*\/>$/ : />$/, ` ${m.attr}="${m.value}"${selfClosing ? ' />' : '>'}`);
          return xml.slice(0, span[0]) + updated + xml.slice(openEnd + 1);
        });
        if (ok) changed.push(f);
      }
      if (changed.length === 0) throw new Error(`set-attr: id "${m.id}" not found in layout "${m.layout}"`);
      return changed;
    }
    case 'wrap': {
      for (const f of layoutFiles(root, m.layout)) {
        const ok = edit(f, (xml) => {
          const span = elementSpan(xml, m.id);
          if (!span) return xml;
          const inner = xml.slice(span[0], span[1]);
          const wrapper = `<${m.with} android:layout_width="match_parent" android:layout_height="wrap_content">\n${inner}\n</${m.with}>`;
          return xml.slice(0, span[0]) + wrapper + xml.slice(span[1]);
        });
        if (ok) changed.push(f);
      }
      if (changed.length === 0) throw new Error(`wrap: id "${m.id}" not found in layout "${m.layout}"`);
      return changed;
    }
    case 'replace-smali-string': {
      const re = new RegExp(`(const-string(?:/jumbo)? \\w+, )"${escapeRe(m.from)}"`, 'g');
      for (const f of smaliFiles(root)) {
        if (edit(f, (t) => t.replace(re, `$1"${m.to}"`))) changed.push(f);
      }
      if (changed.length === 0) throw new Error(`replace-smali-string: "${m.from}" not found in smali`);
      return changed;
    }
    case 'replace-smali-float': {
      // e.g. `const/high16 v6, 0x425c0000    # 55.0f` — a float literal and smali's comment showing its value.
      const re = new RegExp(`const(?:/high16)? (\\w+), 0x[0-9a-f]+(\\s+)# ${escapeRe(javaFloat(m.from))}f$`, 'gm');
      const files = smaliFiles(root);
      const hits = files.reduce((n, f) => n + (readFileSync(f, 'utf8').match(re)?.length ?? 0), 0);
      if (hits === 0) throw new Error(`replace-smali-float: ${m.from} not found in smali`);
      if (hits > 1) throw new Error(`replace-smali-float: ${m.from} appears in ${hits} places; refusing an ambiguous change`);
      const bits = floatBits(m.to);
      const literal = (bits & 0xffff) === 0 ? `const/high16 $1, 0x${bits.toString(16)}` : `const $1, 0x${bits.toString(16)}`;
      for (const f of files) {
        if (edit(f, (t) => t.replace(re, `${literal}$2# ${javaFloat(m.to)}f`))) changed.push(f);
      }
      return changed;
    }
    case 'add-label': {
      for (const layout of m.layouts) {
        const files = layoutFiles(root, layout);
        if (files.length === 0) throw new Error(`add-label: layout "${layout}" not found`);
        for (const f of files) if (edit(f, (xml) => appendToRoot(xml, buildLabel(m.text)))) changed.push(f);
      }
      return changed;
    }
  }
}

export function applyMutations(treeDir: string, spec: MutationSpec): AppliedReport {
  return {
    variant: spec.variant,
    applied: spec.mutations.map((m) => ({
      op: m.op,
      note: m.note,
      files: applyOne(treeDir, m).map((f) => path.relative(treeDir, f)),
    })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, specFile] = process.argv.slice(2);
  if (!dir || !specFile) {
    console.error('usage: tsx drift/apply.ts <decoded-dir> <mutations.json>');
    process.exit(2);
  }
  const report = applyMutations(dir, JSON.parse(readFileSync(specFile, 'utf8')) as MutationSpec);
  for (const a of report.applied) console.log(`  ✓ ${a.op}: ${a.note} (${a.files.length} file(s))`);
}
