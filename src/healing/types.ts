import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, type AppBuild } from '../config/index.js';

export interface Bounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface UiNode {
  className: string;
  resourceId: string;
  text: string;
  contentDesc: string;
  bounds: Bounds;
  enabled: boolean;
  displayed: boolean;
  parentClass: string;
  /** Non-empty texts of the other children of the same parent. */
  siblingTexts: string[];
  /** Position among siblings of the same class under the same parent (0-based). */
  siblingIndex: number;
  /** Absolute indexed xpath, usable as a locator. */
  xpath: string;
}

export const ATTRS = [
  'resourceId',
  'text',
  'contentDesc',
  'className',
  'bounds',
  'parentClass',
  'siblingTexts',
  'siblingIndex',
] as const;
export type Attr = (typeof ATTRS)[number];

export type Fingerprint = Omit<UiNode, 'enabled' | 'displayed' | 'xpath'> & {
  name: string;
  learnedFrom: AppBuild;
  /** Another element on the baseline screen had the same class, id and text (a list item). */
  repeated?: boolean;
  /** The element's text is a value (total, price, counter), so it is not identity evidence. */
  volatileText?: boolean;
};

export type LocatorUsing = 'id' | 'accessibility id' | 'xpath' | '-android uiautomator';

export interface KnownLocator {
  using: LocatorUsing;
  value: string;
  addedFor?: AppBuild;
}

export interface ElementSpec {
  name: string;
  locators: KnownLocator[];
  /** Text shows a value that changes with test data (e.g. a total); never fingerprint it. */
  volatileText?: boolean;
}

export interface HealingConfig {
  thresholds: { heal: number; suspect: number };
  weights: Record<Attr, number>;
  calibratedBy?: string;
}

export function loadHealingConfig(file: string = path.join(REPO_ROOT, 'config', 'healing.json')): HealingConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as HealingConfig;
}
