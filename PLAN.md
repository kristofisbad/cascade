# Cascade plan

Current product contract. Git history holds how it got here.

**Status:** v8 is shipped. Both in-app self-tests pass (AE 26.3: 58/58 and
9/9 order tests). The manual panel check (docked and floating, narrow and
wide) is still open.

## What it does

Cascade adds a live stagger wave to 2D layers (Y, Scale, Rotation, Opacity)
driven by one controller. Users can Update it, Bake it to keys, or Remove it
and get the original animation back.

## Rules

- **2D only.** Any 3D target makes Create or Update reject atomically.
  Position output is `[x, y]` (separated Position writes only Y), and Scale is
  two components.
- **Properties:** `Y` (default on, 50 px), `Scale` (+10%), `Rotation` (30°),
  `Opacity` (−50 points, clamped 0–100). They can be combined. Expressions add
  to native `value`, so ordinary keys keep working underneath.
- **Orders** (stored as stable IDs): `Left → Right` (`left`), `Right → Left`
  (`right`), `Center → Out` (`center`), `Edges → In` (`edges`), and `Random`
  (`random`, generated once and kept across Update). Layers are ordered by
  their visible comp-space center, with Timeline index as the tie-break.
- **Motion:** `Progress` gets keys 0 → 100 over one second from the current
  frame. `Delay` is in frames (default 4). Loop (default on) goes out and back.
  With Loop off, the wave settles once.
- **Generated resources:** one source-free guide Shape layer,
  `Cascade Controls`, with `Progress`, `Delay`, and only the selected amounts,
  in that order. Each member gets one `Cascade Link` Layer Control and owned
  expressions. Step, order, Loop, and IDs live in comments and expression
  literals, never in controls.
- **Create** needs 2+ unlocked 2D layers, one property, and free expression
  slots. It is atomic and one undo step, and selects the controller's
  Progress when done.
- **Update** changes properties, order, and Loop, and keeps Progress keys,
  amount animation, native keys, and user content. It refuses ambiguous or
  edited links and duplicates.
- **Bake** covers the work area with reduced keys after one confirmation:
  `Bake the work area and remove the live rig?`. Cancel reports
  `Bake cancelled.`. It verifies before detaching and rolls back on failure.
- **Remove** runs immediately in one undo step. It clears only this rig's
  expressions and links, and keeps controller content the user added.
- **Ownership** uses `// Cascade:v8:<instance>:<property>` and
  `CascadeRig:v8;`. Old Cascade and StaggeredWaveAnimator resources are never
  adopted, changed, or overwritten.
- Out of scope: 3D, Layer order, horizontal movement, adding members later,
  other properties, presets, and polling.

## Panel

```
☑ Y          ☐ Scale
☐ Rotation   ☐ Opacity
Order  [ Left → Right ▾ ]
☑ Loop
[ Create ]                ← Update when one rig is selected
[ Bake ] [ Remove ]       ← only for a selected rig
3 layers ready.
```

Selecting a controller or member of one healthy rig loads its settings.

Buttons are never disabled. A click on a disabled ScriptUI button fires no
event, not even the `mousedown` refresh, so a button disabled on a stale
selection swallowed the first click (measured in AE 26.5; see the shared
skill's `ae-project-rules.md`). Each handler revalidates and reports refusals
in the status line. Because that refresh can relabel `Create`/`Update` under
the cursor, a click whose label no longer matches the selection does nothing
and the status asks for another click.

## Status messages

`Open a comp.` · `Select 2+ layers.` · `3 layers ready.` ·
`Choose a property.` · `3 layers created.` · `3 layers updated.` ·
`3 layers.` · `Select one Cascade.` · `3D is unsupported.` ·
`Rig is incomplete.` · `3 layers baked.` · `3 layers removed.` ·
`Cascade was not changed.` · `Bake cancelled.`
Expected failures use the status line and tooltip. Only unexpected errors show
an alert.

## Tests

- `tests/cascade_smoke.js` covers expressions, ownership, orders, 2D output,
  labels, confirmations, rollback, and the absence of polling.
- `tests/Cascade-SelfTest.jsx` covers Create, Update, multiple rigs, links,
  Bake, Remove, rejections, separated Y, and parenting in AE.
- `tests/Cascade-Order-SelfTest.jsx` covers all five orders, unique steps,
  ties, and Random stability in AE.
