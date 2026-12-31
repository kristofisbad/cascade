# Cascade project instructions

Cascade is a standalone After Effects ScriptUI tool; this repository is the
canonical source.

- `Cascade.jsx`: canonical ES3 ExtendScript source and panel.
- `tests/cascade_smoke.js`: Node structural and expression smoke test.
  `tests/Cascade-SelfTest.jsx`: comprehensive in-app test.
  `tests/Cascade-Order-SelfTest.jsx`: focused in-app order test.
  `tests/Cascade-Bench.jsx`: expression timing for 10, 50, and 100 followers,
  run through `run-ae-selftest.mjs --timeout 600` like a self-test.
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
- Keep Create and Update atomic (`applyPlan` journals every change), keep Bake
  and Remove scoped to the current instance, and wrap mutations in one undo
  group reached through `finally`.
- Use `\uXXXX` escapes for non-ASCII string literals.
- The self-test sets `$.global.__CASCADE_TEST_FAIL__` to force a rollback; keep
  that hook in `applyPlan`.
- Grid `off` and Gaps `even` must keep writing the exact rig line, steps, and
  expressions of rigs made before those menus existed.
- Keep the `CASCADE_LIBRARY` export list, `version` (`9`), and
  `createRigCore(comp, layers, orderId, loopId[, spread])` (undo-free,
  restores the selection) stable: `after-effects/motion-mcp` calls them.

## Checks

The `run-ae-selftest.mjs` and `sync-installed.mjs` commands below need AE on the
same machine; from the dev server the owner runs `ae-tests.cmd cascade` and
`ae-update.cmd` on the PC instead.

Checks follow the `Plain JSX tool loop` in the shared `ae-extendscript-wsl`
skill. Syntax-check a `.js` copy of all four JSX files after every change,
along with `node tests/cascade_smoke.js`. Host verification runs both
self-tests (the runner exits 3 while another run holds the session lease: wait,
never remove another run's lease):

`node .claude/skills/ae-extendscript-wsl/scripts/run-ae-selftest.mjs --shots /tmp/cascade-shots tests/Cascade-SelfTest.jsx tests/Cascade-Order-SelfTest.jsx`

The `.githooks/post-commit` and `.githooks/post-merge` hooks install
`Cascade.jsx` into the AE 2026 ScriptUI Panels folder on every commit to `main`
and on pull (see `ae-install.json`); by hand:
`node .claude/skills/ae-extendscript-wsl/scripts/sync-installed.mjs .`
