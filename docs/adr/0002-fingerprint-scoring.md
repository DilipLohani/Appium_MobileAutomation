# ADR 0002 — Weighted attribute fingerprints

Status: accepted (2026-12-01, amended 2026-12-13, 2026-12-17)

## Context
A locator is one attribute. When it breaks, we need to tell "the same element,
changed" from "a different element that looks alike".

## Decision
On the baseline build (`LEARN=1`, v1 only) each element is stored with its
resource id, text, content-desc, class, bounds, parent class, sibling texts and
sibling index. Healing scores every candidate as a weighted mean of
per-attribute similarities (`config/healing.json`), with these rules:

- **Identity first:** a node that matches only on position or class scores 0.
- **Asymmetric labels:** an id or content-desc the baseline never had is no
  evidence; one it had and lost is a mismatch.
- **List items** (`repeated`: same class/id/text elsewhere on screen) need their
  row context (sibling texts): without it their score is cut by 25% and they are
  never healed, so they cannot land on the neighbouring row at any threshold.
- **No surviving label, no heal:** if an element had two or more labels (id, text,
  content-desc) and all of them changed, it is *needs review* whatever its score.
  Found on the real v2 screens: with the id and label of every add button changed,
  "PG 3" matched another product's button because both cost $110.
- **Value texts** (`volatileText`, e.g. the cart total) are not identity.
- **Learn once per run:** the first sighting wins, so state changes later in the
  run ("ADDED TO CART") don't overwrite the baseline.
- Heal only with score ≥ `heal` and a lead > 0.05 over the runner-up; between
  `suspect` and `heal` the test fails as *needs review*.

## Consequences
Every rule above came from a benchmark failure (`npm run bench:diagnose`) or a
real fixture, and has a unit test.
