# ADR 0004 — Thresholds come from the benchmark, not from guesses

Status: accepted (2026-12-01, amended 2026-12-13)

## Context
A heal threshold trades recall (drift healed) against false heals (the wrong
element used, which can hide a bug). Picking a number by feel is how
self-healing earns a bad reputation.

## Decision
`npm run bench` generates seeded mutants of the captured v1 screens (rename id,
change text/desc/class, wrap, move, swap siblings, remove) with known ground
truth and measures precision, recall and false-heal rate. `--sweep` tries heal
thresholds from 0.60 to 0.95 and picks the highest-recall one whose false-heal
rate is ≤ 2%. `--write-config` writes it to `config/healing.json` with a pointer
to the history file. A held-out seed is reported alongside, to show the number
is not tuned to one sample. CI runs `--gate`, which fails if the committed
config exceeds the cap.

## Consequences
The README's numbers are reproducible from a commit. Changing the scorer means
re-running the sweep, never editing a threshold by hand.
