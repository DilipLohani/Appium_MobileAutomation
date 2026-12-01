import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePageSource } from '../../../src/healing/page-source.js';
import type { Fingerprint, UiNode } from '../../../src/healing/types.js';

export const PKG = 'com.androidsample.generalstore:id/';

export function handmade(name: string): UiNode[] {
  return parsePageSource(readFileSync(path.resolve(import.meta.dirname, '../../fixtures/handmade', name), 'utf8'));
}

export function fp(node: UiNode, name = 'test.element'): Fingerprint {
  const { enabled: _e, displayed: _d, xpath: _x, ...rest } = node;
  return { ...rest, name, learnedFrom: 'v1' };
}

export function node(overrides: Partial<UiNode>): UiNode {
  return {
    className: 'android.widget.TextView',
    resourceId: '',
    text: '',
    contentDesc: '',
    bounds: { x1: 0, y1: 0, x2: 100, y2: 100 },
    enabled: true,
    displayed: true,
    parentClass: 'android.widget.LinearLayout',
    siblingTexts: [],
    siblingIndex: 0,
    xpath: '/hierarchy/x[1]',
    ...overrides,
  };
}
