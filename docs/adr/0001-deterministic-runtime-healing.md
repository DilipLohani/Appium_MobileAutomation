# ADR 0001 — Deterministic healing at runtime, AI only offline

Status: accepted (2026-12-01)

## Context
Self-healing frameworks often ask an LLM, during the test, "which element is the
button now?". That is slow, costs money per run, gives different answers on
different runs, and can quietly pick a different element. When that happens, a
real bug becomes a green test.

## Decision
- **Level 1 (runtime):** a deterministic scorer compares the element's learned
  fingerprint with every node on screen and heals only above a calibrated
  threshold with a clear lead. Anything else fails the test with the top candidates logged.
- **Level 2 (offline):** the `/heal` Claude Code command reviews what Level 1
  refused, using the live device through appium-mcp. It changes code only on a
  branch (appended locators) or writes a bug report. It never runs in CI.

## Consequences
- Same input, same decision; every heal is explainable from logged evidence.
- Hard drift (id *and* label changed) fails the run until a reviewed change lands.
  That cost is deliberate.
- No API key or network is needed to run the suite.
