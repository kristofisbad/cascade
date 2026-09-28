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

- Cascade v8 supports unlocked 2D visual layers only.
- Current ownership uses only `// Cascade:v8:` expressions and
  `CascadeRig:v8;` metadata. Do not adopt, migrate, bake, remove, or overwrite
  old Cascade or StaggeredWaveAnimator resources.
- Preserve user-authored expressions, effects, keyframes, comments, layer
  state, names, order, and parenting.
- Keep Create and Update atomic, keep Bake and Remove scoped to the current
  instance, and wrap mutations in one undo group reached through `finally`.
- Keep host code ES3-compatible and use `\uXXXX` escapes for non-ASCII string
  literals.

## Required workflow

Use the shared `ae-extendscript-wsl` skill for After Effects, ExtendScript, and
expression work. Update README and PLAN when user-visible behavior or accepted
scope changes.

Run these checks after relevant changes:

```bash
node tests/cascade_smoke.js
cp Cascade.jsx /tmp/Cascade-main.js && node --check /tmp/Cascade-main.js
cp tests/Cascade-SelfTest.jsx /tmp/Cascade-selftest.js && node --check /tmp/Cascade-selftest.js
cp tests/Cascade-Order-SelfTest.jsx /tmp/Cascade-order-selftest.js && node --check /tmp/Cascade-order-selftest.js
```

Run both JSX self-tests in After Effects for host verification, from WSL with
`node .claude/skills/ae-extendscript-wsl/scripts/run-ae-selftest.mjs tests/Cascade-SelfTest.jsx tests/Cascade-Order-SelfTest.jsx`
once the harnesses follow the skill's unattended `AE_SELFTEST` contract. Review the
final diff, commit only Cascade task files, and push the current branch to its
upstream after verification.
