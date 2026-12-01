/**
 * Mutation operators for the healing benchmark. Each operator rewrites a captured
 * UiAutomator2 page source the way a real app change would, and reports where the
 * mutated element ended up (`truthXpath`) — or `null` when no correct match exists.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { REPO_ROOT } from '../src/config/index.js';
import { parsePageSource } from '../src/healing/page-source.js';
import { decide, rankCandidates } from '../src/healing/scorer.js';
import { loadFingerprints } from '../src/healing/store.js';
import { loadHealingConfig, type Fingerprint } from '../src/healing/types.js';

export const OPERATORS = [
  'rename-id',
  'change-text',
  'change-content-desc',
  'change-class',
  'wrap',
  'move',
  'swap-sibling',
  'remove',
] as const;
export type Operator = (typeof OPERATORS)[number];

export interface Mutant {
  id: string;
  screen: string;
  element: string;
  ops: Operator[];
  xml: string;
  truthXpath: string | null;
}

type Attrs = Record<string, string>;
type ONode = Record<string, unknown> & { ':@'?: Attrs };

const TRUTH = 'data-bench-truth';
const PKG_ID = 'com.androidsample.generalstore:id/';
const WORDS = ['buy', 'bag', 'add', 'item', 'start', 'go', 'next', 'order', 'basket', 'pay', 'view', 'list', 'new', 'continue', 'checkout', 'submit', 'user', 'input', 'label', 'action'];
const CLASS_SWAPS: Record<string, string> = {
  'android.widget.Button': 'android.widget.TextView',
  'android.widget.TextView': 'android.widget.Button',
  'android.widget.EditText': 'android.widget.AutoCompleteTextView',
  'android.widget.ImageButton': 'android.widget.ImageView',
  'android.widget.CheckBox': 'android.widget.Switch',
  'android.widget.RadioButton': 'android.widget.CheckBox',
  'android.widget.Spinner': 'android.widget.TextView',
};

const opts = { ignoreAttributes: false, attributeNamePrefix: '', preserveOrder: true, trimValues: false, parseAttributeValue: false } as const;
const parser = new XMLParser(opts);
const builder = new XMLBuilder({ ...opts, suppressEmptyNode: true });

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rng: () => number, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
const tagOf = (n: ONode) => Object.keys(n).find((k) => k !== ':@' && k !== '#text' && !k.startsWith('?'));
const attrsOf = (n: ONode): Attrs => (n[':@'] ??= {});
const childrenOf = (n: ONode) => (n[tagOf(n)!] as ONode[]) ?? [];

interface Located {
  siblings: ONode[];
  index: number;
  node: ONode;
}

/** Find the element at an absolute indexed xpath (same scheme as parsePageSource). */
function locate(doc: ONode[], xpath: string): Located | undefined {
  const walk = (children: ONode[], prefix: string): Located | undefined => {
    const counts = new Map<string, number>();
    for (const [index, child] of children.entries()) {
      const tag = tagOf(child);
      if (!tag) continue;
      const n = (counts.get(tag) ?? 0) + 1;
      counts.set(tag, n);
      const xp = `${prefix}/${tag}[${n}]`;
      if (xp === xpath) return { siblings: children, index, node: child };
      if (xpath.startsWith(`${xp}/`)) return walk(childrenOf(child), xp);
    }
    return undefined;
  };
  const root = doc.find((n) => tagOf(n) === 'hierarchy');
  return root ? walk(childrenOf(root), '/hierarchy') : walk(doc, '');
}

function words(rng: () => number, n: number): string {
  return Array.from({ length: n }, () => pick(rng, WORDS)).join(' ');
}

function camel(s: string): string {
  return s.replace(/ (\w)/g, (_, c: string) => c.toUpperCase());
}

function shiftBounds(b: string, dx: number, dy: number): string {
  const m = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(b);
  if (!m) return b;
  const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
  return `[${x1 + dx},${y1 + dy}][${x2 + dx},${y2 + dy}]`;
}

function sameClassSiblings(loc: Located): ONode[] {
  const tag = tagOf(loc.node);
  return loc.siblings.filter((s) => s !== loc.node && tagOf(s) === tag);
}

export function isApplicable(xml: string, targetXpath: string, op: Operator): boolean {
  const loc = locate(parser.parse(xml) as ONode[], targetXpath);
  if (!loc) return false;
  const a = attrsOf(loc.node);
  if (op === 'rename-id') return Boolean(a['resource-id']);
  if (op === 'swap-sibling') {
    const key = (n: ONode) => `${attrsOf(n)['resource-id']}|${attrsOf(n).text}|${attrsOf(n)['content-desc']}`;
    return sameClassSiblings(loc).some((s) => key(s) !== key(loc.node));
  }
  return true;
}

export function applyOperator(xml: string, targetXpath: string, op: Operator, rng: () => number): { xml: string; truthXpath: string | null } {
  const doc = parser.parse(xml) as ONode[];
  const loc = locate(doc, targetXpath);
  if (!loc) throw new Error(`No element at ${targetXpath}`);
  const a = attrsOf(loc.node);
  let truth: ONode | null = loc.node;

  switch (op) {
    case 'rename-id': {
      const prefix = a['resource-id']?.includes(':id/') ? a['resource-id'].replace(/:id\/.*/, ':id/') : PKG_ID;
      let id = a['resource-id'];
      while (id === a['resource-id']) id = `${prefix}${camel(words(rng, 2))}`;
      a['resource-id'] = id!;
      break;
    }
    case 'change-text': {
      const original = a.text ?? '';
      let text = original;
      while (text === original) {
        const style = Math.floor(rng() * 3);
        const parts = original.split(/\s+/).filter(Boolean);
        if (style === 0 && parts.length > 0) parts[Math.floor(rng() * parts.length)] = pick(rng, WORDS);
        text = style === 0 && parts.length > 0 ? parts.join(' ') : style === 1 ? original.toUpperCase() + (original ? '' : 'NEW') : words(rng, 2);
      }
      a.text = text;
      break;
    }
    case 'change-content-desc':
      a['content-desc'] = words(rng, 2);
      break;
    case 'change-class': {
      const tag = tagOf(loc.node)!;
      const next = CLASS_SWAPS[tag] ?? 'android.widget.TextView';
      const replacement: ONode = { [next]: loc.node[tag], ':@': { ...a, class: next } };
      loc.siblings[loc.index] = replacement;
      truth = replacement;
      break;
    }
    case 'wrap': {
      const wrapper: ONode = {
        'android.widget.FrameLayout': [loc.node],
        ':@': { class: 'android.widget.FrameLayout', text: '', 'resource-id': '', 'content-desc': '', enabled: 'true', displayed: 'true', bounds: a.bounds ?? '' },
      };
      loc.siblings[loc.index] = wrapper;
      break;
    }
    case 'move': {
      const dy = (rng() < 0.5 ? -1 : 1) * (60 + Math.floor(rng() * 340));
      const dx = Math.floor((rng() - 0.5) * 120);
      a.bounds = shiftBounds(a.bounds ?? '', dx, dy);
      break;
    }
    case 'swap-sibling': {
      const others = sameClassSiblings(loc);
      if (others.length === 0) throw new Error(`swap-sibling not applicable at ${targetXpath}`);
      const other = pick(rng, others);
      const b = attrsOf(other);
      for (const k of ['text', 'resource-id', 'content-desc']) [a[k], b[k]] = [b[k] ?? '', a[k] ?? ''];
      truth = other;
      break;
    }
    case 'remove':
      loc.siblings.splice(loc.index, 1);
      truth = null;
      break;
  }

  if (!truth) return { xml: builder.build(doc) as string, truthXpath: null };
  attrsOf(truth)[TRUTH] = '1';
  const marked = builder.build(doc) as string;
  const order: boolean[] = [];
  const walk = (children: ONode[]) => {
    for (const c of children) {
      if (!tagOf(c)) continue;
      order.push(attrsOf(c)[TRUTH] === '1');
      walk(childrenOf(c));
    }
  };
  const parsed = parser.parse(marked) as ONode[];
  const root = parsed.find((n) => tagOf(n) === 'hierarchy');
  walk(root ? childrenOf(root) : parsed);
  const truthXpath = parsePageSource(marked)[order.indexOf(true)]!.xpath;
  return { xml: marked.replace(` ${TRUTH}="1"`, ''), truthXpath };
}

/** Elements captured on screens that are not fixtures (the terms dialog). */
const NOT_ON_FIXTURE_SCREENS = new Set(['cart.termsClose']);

interface Target {
  element: string;
  screen: string;
  xml: string;
  xpath: string;
}

function defaultTargets(fingerprints: Record<string, Fingerprint>, fixtureDir: string): Target[] {
  const cfg = loadHealingConfig();
  return Object.entries(fingerprints)
    .filter(([name]) => !NOT_ON_FIXTURE_SCREENS.has(name))
    .map(([element, fp]) => {
      const screen = element.split('.')[0]!;
      const xml = readFileSync(path.join(fixtureDir, `${screen}.xml`), 'utf8');
      const d = decide(rankCandidates(fp, parsePageSource(xml), cfg.weights), cfg.thresholds);
      if (d.kind !== 'healed') throw new Error(`Baseline fingerprint ${element} does not resolve on its v1 screen`);
      return { element, screen, xml, xpath: d.best.node.xpath };
    });
}

export function generateMutants(opts: {
  seed: number;
  count: number;
  maxOpsPerMutant: 1 | 2;
  fingerprints?: Record<string, Fingerprint>;
  fixtureDir?: string;
}): Mutant[] {
  const rng = mulberry32(opts.seed);
  const targets = defaultTargets(opts.fingerprints ?? loadFingerprints(), opts.fixtureDir ?? path.join(REPO_ROOT, 'tests', 'fixtures', 'v1'));
  const out: Mutant[] = [];
  for (let i = 0; i < opts.count; i++) {
    const t = pick(rng, targets);
    const wanted = 1 + Math.floor(rng() * opts.maxOpsPerMutant);
    const ops: Operator[] = [];
    let xml = t.xml;
    let truth: string | null = t.xpath;
    while (ops.length < wanted && truth) {
      const candidates = OPERATORS.filter((op) => !ops.includes(op) && isApplicable(xml, truth!, op));
      const op = pick(rng, candidates);
      if (op === 'remove' && ops.length > 0) continue;
      ({ xml, truthXpath: truth } = applyOperator(xml, truth, op, rng));
      ops.push(op);
    }
    out.push({ id: `${opts.seed}-${i}`, screen: t.screen, element: t.element, ops, xml, truthXpath: truth });
  }
  return out;
}
