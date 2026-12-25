import { parsePageSource } from '../../../src/healing/page-source.js';
import type { DriverPort } from '../../../src/healing/finder.js';
import type { KnownLocator, UiNode } from '../../../src/healing/types.js';

/** A DriverPort whose "screen" is a page-source XML string. Elements are UiNodes. */
export class FakePort implements DriverPort<UiNode> {
  readonly finds: KnownLocator[] = [];
  constructor(public xml: string) {}

  async find(l: KnownLocator): Promise<UiNode | null> {
    this.finds.push(l);
    const nodes = parsePageSource(this.xml);
    const hit = nodes.filter((n) =>
      l.using === 'id'
        ? n.resourceId === l.value
        : l.using === 'accessibility id'
          ? n.contentDesc === l.value
          : l.value.startsWith('//')
            ? n.className === l.value.slice(2)
            : n.xpath === l.value,
    );
    return hit[0] ?? null;
  }
  async pageSource() {
    return this.xml;
  }
  async screenshot() {
    return 'cG5n';
  }
  async nodeOf(e: UiNode, nodes: UiNode[]) {
    return nodes.find((n) => n.xpath === e.xpath);
  }
  async isUsable(e: UiNode) {
    return { enabled: e.enabled, displayed: e.displayed };
  }
}
