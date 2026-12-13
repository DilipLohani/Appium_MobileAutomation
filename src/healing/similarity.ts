import type { Attr, Fingerprint, UiNode } from './types.js';

/** Attributes that identify an element; positional ones alone are not evidence. */
export const IDENTITY_ATTRS: readonly Attr[] = ['resourceId', 'text', 'contentDesc'];

const BOUNDS_DECAY_PX = 1500;

function normalise(value: string, isId = false): string {
  const v = isId ? value.replace(/^.*:id\//, '') : value;
  return v.trim().toLowerCase();
}

function tokens(value: string): string[] {
  return value
    .replace(/:id\//, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  const union = new Set([...A, ...B]).size;
  return union === 0 ? 0 : inter / union;
}

export function stringSimilarity(a: string, b: string, isId = false): number | null {
  if (!a && !b) return null;
  if (!a || !b) return 0;
  const na = normalise(a, isId);
  const nb = normalise(b, isId);
  if (na === nb) return 1;
  const editRatio = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  const raw = isId ? [a.replace(/^.*:id\//, ''), b.replace(/^.*:id\//, '')] : [a, b];
  return 0.5 * jaccard(tokens(raw[0]!), tokens(raw[1]!)) + 0.5 * editRatio;
}

function simpleClass(c: string): string {
  return c.split('.').pop() ?? c;
}

export function attributeSimilarity(attr: Attr, fp: Fingerprint, node: UiNode): number | null {
  switch (attr) {
    // A label the baseline never had (newly added id / content-desc) is no evidence either way;
    // a label the baseline had and the candidate lacks is a mismatch.
    case 'resourceId':
      return fp.resourceId ? stringSimilarity(fp.resourceId, node.resourceId, true) : null;
    case 'text':
      return fp.volatileText ? null : stringSimilarity(fp.text, node.text);
    case 'contentDesc':
      return fp.contentDesc ? stringSimilarity(fp.contentDesc, node.contentDesc) : null;
    case 'className':
      if (!fp.className && !node.className) return null;
      return fp.className === node.className ? 1 : stringSimilarity(simpleClass(fp.className), simpleClass(node.className)) ?? 0;
    case 'parentClass':
      if (!fp.parentClass && !node.parentClass) return null;
      return fp.parentClass === node.parentClass ? 1 : 0;
    case 'bounds': {
      const cx = (b: UiNode['bounds']) => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] as const;
      const [ax, ay] = cx(fp.bounds);
      const [bx, by] = cx(node.bounds);
      return Math.max(0, 1 - Math.hypot(ax - bx, ay - by) / BOUNDS_DECAY_PX);
    }
    case 'siblingTexts':
      if (fp.siblingTexts.length === 0 && node.siblingTexts.length === 0) return null;
      return jaccard(fp.siblingTexts, node.siblingTexts);
    case 'siblingIndex':
      return Math.max(0, 1 - 0.5 * Math.abs(fp.siblingIndex - node.siblingIndex));
  }
}
