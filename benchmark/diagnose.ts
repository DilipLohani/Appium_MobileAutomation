import { parsePageSource } from '../src/healing/page-source.js';
import { decide, rankCandidates } from '../src/healing/scorer.js';
import { loadFingerprints } from '../src/healing/store.js';
import { loadHealingConfig } from '../src/healing/types.js';
import { generateMutants } from './operators.js';
const fps = loadFingerprints(); const cfg = loadHealingConfig();
/** npm run bench:diagnose -- [wrong|missed] — list benchmark mutants the healer got wrong or missed, with per-attribute evidence. */
const want = process.argv[2] ?? 'wrong';
for (const m of generateMutants({ seed: 42, count: 3000, maxOpsPerMutant: 2 })) {
  const nodes = parsePageSource(m.xml);
  const ranked = rankCandidates(fps[m.element]!, nodes, cfg.weights);
  const d = decide(ranked, cfg.thresholds);
  const ok = d.kind === 'healed' ? d.best.node.xpath === m.truthXpath : m.truthXpath === null;
  const kind = d.kind === 'healed' && !ok ? 'wrong' : !ok ? 'missed' : 'ok';
  if (kind !== want) continue;
  const truthRank = ranked.findIndex((c) => c.node.xpath === m.truthXpath);
  const f = (c: (typeof ranked)[0]) => `${c.score.toFixed(2)} id=${c.node.resourceId.replace(/.*:id\//,'')} t="${c.node.text}" ${JSON.stringify(Object.fromEntries(Object.entries(c.evidence).map(([k,v])=>[k,+v!.toFixed(2)])))}`;
  console.log(`${m.element} [${m.ops}] -> ${d.kind} truthRank=${truthRank}\n  best ${f(ranked[0]!)}\n  2nd  ${f(ranked[1]!)}${truthRank>1?`\n  truth ${f(ranked[truthRank]!)}`:''}`);
}
