# ADR 0002 — Weighted attribute fingerprints

Status: accepted (2026-12-01, amended 2026-12-13)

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
  row context (sibling texts) or their score is cut by 25%, so they cannot heal
  onto the neighbouring row.
- **Value texts** (`volatileText`, e.g. the cart total) are not identity.
- **Learn once per run:** the first sighting wins, so state changes later in the
  run ("ADDED TO CART") don't overwrite the baseline.
- Heal only with score ≥ `heal` and a lead > 0.05 over the runner-up; between
  `suspect` and `heal` the test fails as *needs review*.

## Consequences
Every rule above came from a benchmark failure (`npm run bench:diagnose`) or a
real fixture, and has a unit test.
