import { XMLParser } from 'fast-xml-parser';
import type { Bounds, KnownLocator, UiNode } from './types.js';

type OrderedNode = Record<string, unknown> & { ':@'?: Record<string, string> };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  parseAttributeValue: false,
  trimValues: false,
});

function tagOf(node: OrderedNode): string | undefined {
  return Object.keys(node).find((k) => k !== ':@' && k !== '#text' && !k.startsWith('?'));
}

function parseBounds(raw: string | undefined): Bounds {
  const m = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(raw ?? '');
  if (!m) return { x1: 0, y1: 0, x2: 0, y2: 0 };
  return { x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) };
}

export function parsePageSource(xml: string): UiNode[] {
  const out: UiNode[] = [];

  const walk = (children: OrderedNode[], parentPath: string, parentClass: string) => {
    const elements = children.filter((c) => tagOf(c) !== undefined);
    const tagCounts = new Map<string, number>();
    const classCounts = new Map<string, number>();
    const attrsOf = (c: OrderedNode) => c[':@'] ?? {};
    // Text inputs hold user data (or a hint), not screen structure: they are not sibling context.
    const isInput = (c: OrderedNode) => /EditText|AutoCompleteTextView/.test(attrsOf(c).class ?? tagOf(c)!);
    const texts = elements.map((c) => (isInput(c) ? '' : (attrsOf(c).text ?? '')));

    elements.forEach((child, i) => {
      const tag = tagOf(child)!;
      const attrs = attrsOf(child);
      const tagIdx = (tagCounts.get(tag) ?? 0) + 1;
      tagCounts.set(tag, tagIdx);
      const xpath = `${parentPath}/${tag}[${tagIdx}]`;
      const className = attrs.class ?? tag;
      const classIdx = classCounts.get(className) ?? 0;
      classCounts.set(className, classIdx + 1);

      out.push({
        className,
        resourceId: attrs['resource-id'] ?? '',
        text: attrs.text ?? '',
        contentDesc: attrs['content-desc'] ?? '',
        bounds: parseBounds(attrs.bounds),
        enabled: attrs.enabled !== 'false',
        displayed: attrs.displayed !== 'false',
        parentClass,
        siblingTexts: texts.filter((t, j) => j !== i && t !== ''),
        siblingIndex: classIdx,
        xpath,
      });
      walk((child[tag] as OrderedNode[]) ?? [], xpath, className);
    });
  };

  const doc = parser.parse(xml) as OrderedNode[];
  const root = doc.find((n) => tagOf(n) === 'hierarchy');
  if (root) walk((root.hierarchy as OrderedNode[]) ?? [], '/hierarchy', 'hierarchy');
  else walk(doc, '', '');
  return out;
}

export function locatorForNode(node: UiNode, all: UiNode[]): KnownLocator {
  if (node.resourceId && all.filter((n) => n.resourceId === node.resourceId).length === 1) {
    return { using: 'id', value: node.resourceId };
  }
  if (node.contentDesc && all.filter((n) => n.contentDesc === node.contentDesc).length === 1) {
    return { using: 'accessibility id', value: node.contentDesc };
  }
  return { using: 'xpath', value: node.xpath };
}

/** The page-source node a locator points at, if it can be resolved from the XML alone. */
export function nodeForLocator(l: KnownLocator, nodes: UiNode[]): UiNode | undefined {
  if (l.using === 'id') return nodes.find((n) => n.resourceId === l.value);
  if (l.using === 'accessibility id') return nodes.find((n) => n.contentDesc === l.value);
  if (l.using === 'xpath') return nodes.find((n) => n.xpath === l.value);
  return undefined;
}
