# Cascade project instructions

Cascade is a standalone Adobe After Effects ScriptUI tool. This repository is
the canonical source.

## Stack and layout

- `Cascade.jsx` is the canonical ES3-compatible ExtendScript source and panel.
- `tests/cascade_smoke.js` is the Linux/Node structural and expression smoke test.
- `tests/Cascade-SelfTest.jsx` is the comprehensive in-app After Effects test.
- `tests/Cascade-Order-SelfTest.jsx` is the focused in-app order test.
- `README.md` is concise user documentation; `PLAN.md` records the product
  contract and acceptance criteria.

## Product invariants

- Cascade v9 is leader-based: followers copy any supported keyed property of
  one leader layer. Unlocked 2D and 3D layers can join; cameras and lights
  cannot.
- Current ownership uses only `// Cascade:v9:<instance>:<key>` expressions and
  `CascadeRig:v9;` metadata. Do not adopt, migrate, bake, remove, or overwrite
  v8 or older Cascade or StaggeredWaveAnimator resources.
- Every generated expression falls back to the property's own `value` on any
  error, and is checked through `expressionError` after it is assigned.
- Preserve user-authored expressions, effects, keyframes, comments, layer
  state, names, order, and parenting.
- Keep Create and Update atomic (`applyPlan` journals every change), keep
  Bake and Remove scoped to the current instance, and wrap mutations in one
  undo group reached through `finally`.
- Keep host code ES3-compatible and use `\uXXXX` escapes for non-ASCII string
  literals.

## Required workflow

Use the shared `ae-extendscript-wsl` skill for After Effects, ExtendScript, and
expression work. Update README and PLAN when user-visible behavior or accepted
scope changes.

Run these checks after every code change (seconds):

```bash
node tests/cascade_smoke.js
cp Cascade.jsx /tmp/Cascade-main.js && node --check /tmp/Cascade-main.js
cp tests/Cascade-SelfTest.jsx /tmp/Cascade-selftest.js && node --check /tmp/Cascade-selftest.js
cp tests/Cascade-Order-SelfTest.jsx /tmp/Cascade-order-selftest.js && node --check /tmp/Cascade-order-selftest.js
```

Run both JSX self-tests in After Effects for host verification, from WSL with
`node .claude/skills/ae-extendscript-wsl/scripts/run-ae-selftest.mjs --shots /tmp/cascade-shots tests/Cascade-SelfTest.jsx tests/Cascade-Order-SelfTest.jsx`.
Pass `--only <case ID or part of its name>` (repeatable) to run only the cases
the change affects; run every case when shared host code changes or before
installing. See "Choose the checks" in the skill.
Both harnesses follow the unattended `AE_SELFTEST` contract. The runner holds
the shared AE session lease (`figma-to-ae-auto-session.lock` in Windows
`%TEMP%`) and exits 3 while another run holds it: wait, and never remove or
rename another run's lease. Never send JSX to AE outside the runner. The self-test sets
`$.global.__CASCADE_TEST_FAIL__` to force a rollback; keep that hook in
`applyPlan`. Review the final diff, commit only Cascade task files, and push
the current branch to its upstream after verification.
