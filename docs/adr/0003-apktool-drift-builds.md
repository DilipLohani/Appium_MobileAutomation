# ADR 0003 — Real drift builds from the original APK

Status: accepted (2026-12-01)

## Context
Demos that "break" a locator in test code show nothing: the app never changed.
We have no source code for the practice app.

## Decision
`scripts/make-drift-builds.sh` decodes `apps/General-Store.apk` with apktool,
applies declarative mutations from `drift/mutations/<variant>.json`
(`rename-id`, `set-attr`, `wrap`, `replace-smali-string`, `replace-smali-float`),
rebuilds, aligns and signs. `v2-drift` holds UI changes only; `v3-bug` holds
real defects (wrong toast text, disabled checkout, a mispriced product).

## Consequences
- Reproducible: anyone with apktool and build-tools gets the same APKs; only
  the JSON specs are committed, never the APKs.
- Logic bugs are limited to what can be changed in resources or smali constants.
- Drift builds use a different signing key, so the app is reinstalled between builds.
