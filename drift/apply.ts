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
  | { op: 'replace-smali-string'; from: string; to: string; note: string };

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
      const smaliDirs = readdirSync(root)
        .filter((d) => d.startsWith('smali'))
        .map((d) => path.join(root, d));
      for (const f of smaliDirs.flatMap((d) => walk(d, (x) => x.endsWith('.smali')))) {
        if (edit(f, (t) => t.replace(re, `$1"${m.to}"`))) changed.push(f);
      }
      if (changed.length === 0) throw new Error(`replace-smali-string: "${m.from}" not found in smali`);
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
