import { parsePageSource } from '../src/healing/page-source.js';
import { decide, rankCandidates } from '../src/healing/scorer.js';
import type { Fingerprint, HealingConfig } from '../src/healing/types.js';
import { OPERATORS, type Mutant, type Operator } from './operators.js';

export type { Mutant } from './operators.js';

export interface Counts {
  total: number;
  correctHeal: number;
  wrongHeal: number;
  correctRefusal: number;
  missedHeal: number;
}

export interface Metrics extends Counts {
  precision: number;
  recall: number;
  falseHealRate: number;
  byOperator: Record<Operator, Counts>;
}

export interface SweepResult {
  heal: number;
  suspect: number;
  metrics: Metrics;
}

type Outcome = keyof Omit<Counts, 'total'>;
const empty = (): Counts => ({ total: 0, correctHeal: 0, wrongHeal: 0, correctRefusal: 0, missedHeal: 0 });

export function outcomeOf(m: Mutant, fingerprints: Record<string, Fingerprint>, config: HealingConfig): Outcome {
  const fp = fingerprints[m.element];
  if (!fp) throw new Error(`No fingerprint for ${m.element}`);
  const d = decide(rankCandidates(fp, parsePageSource(m.xml), config.weights), config.thresholds);
  if (d.kind === 'healed') return d.best.node.xpath === m.truthXpath ? 'correctHeal' : 'wrongHeal';
  return m.truthXpath === null ? 'correctRefusal' : 'missedHeal';
}

export function evaluate(mutants: Mutant[], fingerprints: Record<string, Fingerprint>, config: HealingConfig): Metrics {
  const all = empty();
  const byOperator = Object.fromEntries(OPERATORS.map((op) => [op, empty()])) as Record<Operator, Counts>;
  for (const m of mutants) {
    const o = outcomeOf(m, fingerprints, config);
    all.total++;
    all[o]++;
    for (const op of m.ops) {
      byOperator[op].total++;
      byOperator[op][o]++;
    }
  }
  const healed = all.correctHeal + all.wrongHeal;
  const healable = mutants.filter((m) => m.truthXpath !== null).length;
  return {
    ...all,
    precision: healed === 0 ? 1 : all.correctHeal / healed,
    recall: healable === 0 ? 1 : all.correctHeal / healable,
    falseHealRate: all.total === 0 ? 0 : all.wrongHeal / all.total,
    byOperator,
  };
}

export function sweep(
  mutants: Mutant[],
  fingerprints: Record<string, Fingerprint>,
  config: HealingConfig,
  grid: number[],
): SweepResult[] {
  return grid.map((heal) => {
    const thresholds = { heal, suspect: Math.min(config.thresholds.suspect, Math.round((heal - 0.05) * 1000) / 1000) };
    return { heal, suspect: thresholds.suspect, metrics: evaluate(mutants, fingerprints, { ...config, thresholds }) };
  });
}

export function pickThresholds(results: SweepResult[], maxFalseHealRate = 0.02): SweepResult {
  const ok = results.filter((r) => r.metrics.falseHealRate <= maxFalseHealRate);
  if (ok.length === 0) throw new Error(`No threshold keeps the false-heal rate at or below ${maxFalseHealRate}`);
  return ok.reduce((best, r) =>
    r.metrics.recall > best.metrics.recall || (r.metrics.recall === best.metrics.recall && r.heal > best.heal) ? r : best,
  );
}
