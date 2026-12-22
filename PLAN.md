# Cascade plan

Current plan. Git history holds how it got here.

**Status:** v9 (leader-based Cascade, below) is shipped on `main`, library mode
included. Both self-tests pass on After Effects 2026 with the JavaScript
expression engine (37/37 and 18/18, 2026-12-22), and `node tests/cascade_smoke.js`
passes. v8 is in Git history for older projects.

## Leader-based Cascade (v9)

### Problem

v8 decides the motion for the user: four fixed properties (Y, Scale,
Rotation, Opacity), a built-in sine or linear shape, and an abstract
`Progress` slider. Motion designers think in keyframes and want to stagger any
property: a blur, a color, a rectangle size, a trim path.

### Idea

The user animates one layer, the **leader**, with ordinary keyframes on any
properties. Cascade makes the other selected layers copy that animation, one
after another, in the chosen order. The leader's keys and easing stay the
single source, so editing them updates every layer.

### User flow

1. Animate one layer with any properties and easing.
2. Select it together with the other layers.
3. Choose **From**, **Grid**, **Gaps**, and **Loop** and click **Create**.
4. Adjust **Delay** live on `Cascade Controls`.
5. Key a new property on the leader, change a menu, or select the rig
   plus new layers, then click **Update**.
6. **Bake** to ordinary keys, or **Remove** to get the original layers back.

### Panel

```
From  [ Center      ▾ ]
Grid  [ Off         ▾ ]
Gaps  [ Even        ▾ ]
Loop  [ Off         ▾ ]

[        Create        ]      ← Update when one rig is selected
[  Bake  ]  [ Remove  ]
────────────────────────
Leader: Circle 1
3 properties · 6 layers
```

- Labels align in one column and the dropdowns share one width.
- Create is the one full-width primary button.
- The status area has two short lines (leader, then counts) under a divider.
  Details such as skipped properties go in its tooltip.
- No version number appears in the panel or README.
- Buttons are never disabled. Each click revalidates and reports refusals in
  the status area. A click whose Create/Update label changed under the
  cursor does nothing and asks for another click (the v8 rule).
- Refresh on capture-phase `mousedown` and `onActivate`. No polling.

### From (order)

`Left`, `Right`, `Center`, `Edges`, `Top`, `Bottom`, `Leader`, `Random`,
stored as stable IDs.

- The orders sort all members, the leader included, into unique steps
  0, 1, 2… by visible comp-space center, with Timeline index as the
  tie-break (as in v8).
- `Leader` sorts by distance from the leader, so the motion spreads outward
  from it.
- `Random` is generated once and kept across Update.
- 3D layers sort by their comp-space X/Y. Depth order is out of scope.

### Grid

`Off` (default), `On`, `X only`, `Y only`, stored as `off`, `on`, `x`, `y`.
Off is the one-step-per-layer order above. The others give layers the same
distance from the start the same step, so whole columns, rows, or rings start
together. `Random` always uses Off.

- Left, Right, Top, and Bottom step by column or row. Center, Edges, and
  Leader step by straight-line distance in cells, or by columns (`X only`) or
  rows (`Y only`). One cell is one step in both directions, whatever its
  shape. The nearest layer is step 0.
- **Rows and columns are found from the layers' places**, never asked for.
  Centers closer than a quarter of the usual neighbour distance share a line.
  A short row shifted sideways keeps its fraction of a cell. Layers at one
  place share a step.
- Places are read at the layout pose without this rig's own expressions (not
  at the current time, unlike the plain orders), so Update finds the same
  grid. The leader's other end and the anchors instead of the content centers
  are tried too; the reading that keeps the most layers apart on the fewest
  lines wins.
- Layers that share a parent are read in that parent's space; X and Y only.
- When every layer would start together, Create and Update refuse with
  `Nothing to stagger.` and change nothing.
- The result's tooltip names the grid: `Grid: 4 columns, 3 rows.`

### Gaps

`Even` (default), `Growing`, `Shrinking`, `Tight ends`, stored as `even`,
`grow`, `shrink`, `ends`. A quadratic ease on `step ÷ last step`, so only the
steps between the first and last layer move. It works with and without Grid.

The distance and ease formulas follow anime.js's `stagger` (MIT, © 2025 Julian
Garnier, credited in the source); the grid detection is Cascade's own.

### Timing

- The leader plays exactly when it is keyed. Each layer is offset by
  `(step − leaderStep) × Delay`, so layers before the leader in the order
  play earlier.
- `Delay` is in frames (default 4) and lives on `Cascade Controls`.
- **Loop** (panel, changed with Update):
  - `Off`: the animation plays once per layer.
  - `Wave`: each layer repeats the animation forever, offset by Delay. It is
    already running at the comp start, so loops are seamless and the period
    is the leader's animation length.
  - `Seq`: all layers play in order, and the whole sequence restarts one
    Delay after the last layer finishes.
- The loop range is shared by all properties: from the earliest first key to
  the latest last key across the wired leader properties. Properties with
  different key ranges therefore stay in sync.
- With Loop on, the leader gets an owned loop expression on each wired
  property so it loops with the others. If a leader property already has a
  user expression (for example `loopOut("pingpong")`), Cascade does not touch
  it. Followers copy its result without Cascade's looping, and the tooltip
  says so.

### Layout pose

Followers copy the leader's change, not its values, so Cascade must know
which leader key matches the layers' own layout (where the user placed them):
the last key (the animation ends at the layout, an intro) or the first key
(it starts at the layout, an outro). This is never a panel setting.

- **Detected at Create and Update.** Every wired property whose followers'
  own values equal the leader's first or last key value votes for that end.
  Position votes per component, so rows and grids that share a coordinate
  also count. The majority wins. With no clear answer the layout is the last
  key, because intros are the common case.
- **Hidden override:** `Cascade Controls` gets a `Start at layout` checkbox
  that Create and Update set from the detection. Toggling it takes effect
  live, without Update. Off means layers end at their layout, on means they
  start there.
- A bump that starts and ends on the same values works either way.

### How properties are copied

Wired properties are the leader properties that have two or more keyframes
(a single key is not animation) and pass AE's own checks (`canSetExpression` and a numeric, spatial, or color value type).
Each follower gets the leader's change relative to the layout pose (`leaderRest` is the leader's value at that key):

| Kind | Follower value |
|---|---|
| Scale, Opacity (layer and shape-group transform, Fill and Stroke opacity), Rectangle/Ellipse Size | proportional: `own × leader ÷ leaderRest` per component (additive when that component's rest is 0) |
| Other numbers and positions (Position, Rotation, Anchor, effect sliders, angles, points, Trim Paths, Roundness, Stroke Width, Repeater, text animator values, mask opacity/feather/expansion) | additive: `own + (leader − leaderRest)` |
| Colors | exact: the leader's color |
| Dropdowns (`isDropdownEffect`) and one-dimensional effect parameters whose leader keys are all Hold (checkboxes) | exact, baked as Hold keys |

Other properties keyed with Hold keep their own kind, so a Hold-keyed
Position still moves each follower relative to its own layout.

Proportional copying keeps fades and scale-ups correct for layers whose own
values differ from the leader's: a follower at 50% opacity fades 0 → 50.

Not copied, and listed as skipped: shape and mask paths, Source Text, Time
Remap, Marker, Curves and other custom-data parameters, layer pickers, and
any property that cannot take an expression.

### Matching followers' properties

1. Same path of names and match names (for example
   `Contents › Rectangle 1 › Rectangle Path 1 › Size`, or effect `Glow` ›
   `Glow Radius`).
2. Otherwise, the same match name at the same index among its siblings, so
   `Rectangle 2` still matches.
3. Separated Position maps component-wise in both directions: a separated
   leader can drive a combined follower Position, and the reverse.
4. A 3D leader driving a 2D follower uses X and Y only.

A property that has no match on a follower, or whose expression slot holds a
user expression there, is skipped for that follower and reported. Nothing is
overwritten. A generated expression that AE reports as an error is removed
again, and that property is reported as skipped.

### Generated resources

- One source-free guide Shape layer, `Cascade Controls` (suffix only if
  needed), with `Delay` (slider), `Leader` (Layer Control), and `Start at layout`
  (checkbox).
- Every member, the leader included, gets one `Cascade Link` Layer Control.
- Followers get one owned expression per wired property. The leader gets
  owned expressions only when Loop is on.
- Steps, order, Grid, Gaps, Loop, IDs, and copy kinds live in comments and
  expression literals, never in controls.
- Every expression falls back to the property's own `value` on any error,
  missing control, or missing leader. A rig can stop working, but it never
  shows an expression error.
- Re-pointing `Leader` takes effect live for matching paths. Update rescans
  the new leader's properties and recomputes the steps. A new leader that is
  not a member yet joins the rig on Update.
- Expressions read the leader through match-name paths
  (`L("ADBE Transform Group")("ADBE Position")`). Children of indexed groups
  (effects, shape groups, masks, text animators) are addressed by name, or by
  index when siblings share the name.
- With Loop on, the leader's loop expression changes the leader only outside
  its key range. Followers always sample the leader inside that range, so
  they read its real keys.
- In Seq, a layer waits at the start pose until its turn and holds its end
  pose after it finishes, until the whole sequence restarts.

### Actions

- **Create** needs 2+ unlocked layers (2D or 3D, no cameras or lights) and a
  leader with at least one supported keyed property. The leader is the
  selected layer that has keyframes, or the first-clicked one when several
  do. Create is atomic, one undo step, and reports wired and skipped counts.
- **Update** rescans the leader, wires newly keyed properties, unwires
  properties that lost their keys, applies From, Grid, Gaps, and Loop, re-detects the layout pose, and adds selected
  layers that are not members yet. It keeps Delay, Delay keys, native keys,
  and user content. It refuses ambiguous or edited links and duplicates.
- **Bake** covers the work area with reduced keys after one confirmation
  (`Bake the work area and remove the live rig?`), for every wired property
  of every member, the leader's loop included. Keys inside the work area are
  replaced by the baked result; keys outside it are kept. It samples
  everything first, verifies before detaching, and on failure restores the
  original keys (with their easing) and expressions.
- **Remove** runs immediately in one undo step, clears only this rig's
  expressions and links, and keeps controller content the user added.
- Every mutation is wrapped in one undo group closed in `finally`.

### Ownership

`// Cascade:v9:<instance>:<property key>` and `CascadeRig:v9;`. v8 rigs and
older Cascade or StaggeredWaveAnimator resources are never adopted, changed,
or overwritten. Selecting one shows `Old Cascade found.` and refuses
mutation.

### Library mode

- When `CASCADE_LIBRARY` is visible as a non-null object in the enclosing
  scope, `Cascade.jsx` fills it and returns without building the panel:
  `version` (`9`), `createRigCore`, and read-only rig helpers (`validateRig`,
  `findController`, `findControllers`, `findRigMembers`, `parseRigLine`,
  `layerRigId`, `expressionOwnedBy`).
- `createRigCore(comp, layers, orderId, loopId, spread)` does Create's validation,
  planning, journal, and rollback, opens no undo group, and restores the
  selection in its original order. It returns `{ instanceId, controller,
  leader, layers, count, wired, skipped, startAtLayout, grid }`. `spread` is
  optional, `{ grid, gaps }` with the stored IDs; without it the result is the
  plain order. `grid` is `null` unless a grid was used.
- The panel's Create wraps `createRig` in the `Create Cascade` undo group and
  selects the controller. Update, Bake, and Remove are panel-only.
- `after-effects/motion-mcp` pins this API (`cascade.create`, pinned to
  commit `010de35`) and calls `createRigCore` on 2–50 target layers. Keep the
  export names, `version`, and the signature stable, or change both
  repositories together.

### Status messages

Context: `Open a comp.` · `Select 2+ layers.` · `Animate one layer first.` ·
`No supported properties.` · `Nothing to stagger.` · `6 layers ready.` · `6 layers.` (rig selected) ·
`Select one Cascade.` · `Rig is incomplete.` · `Old Cascade found.`

Results: `6 layers created.` · `6 layers updated.` · `6 layers baked.` ·
`Bake cancelled.` · `6 layers removed.` · `Cascade was not changed.`

Counts of skipped properties appear as `2 skipped` after a result, with the
names in the tooltip. Only unexpected errors show an alert.

### Out of scope

StaggerIt-style layer shifting (StaggerIt stays a separate tool), depth
order, shape and mask paths, Source Text, Time Remap, a `Bounce` loop, a
"keep own colors" mode, presets, and polling.

### Verification

- `tests/cascade_smoke.js` runs the property engine against mock property
  trees and evaluates the generated expressions in every loop mode.
- `tests/Cascade-SelfTest.jsx` covers the effect list below, shapes, 3D,
  separated Position, all loop modes, layout-pose detection, forced
  rollback, Bake, Remove, and the panel at two widths.
- `tests/Cascade-Order-SelfTest.jsx` covers every From order and its timing,
  Grid, and Gaps.
- Still manual: that each action is one undo step (a script cannot trigger
  Undo), and real mouse clicks in a docked panel.

### Acceptance criteria

- A leader keyed on Position, Scale, Opacity, Gaussian Blur, Fill color, and
  Rectangle Size drives five followers in every From order. Each starts
  `Delay` frames apart and ends on its own layout. The same leader keyed in reverse is detected as
  starting at the layout, and toggling `Start at layout` flips it live.
- These are verified in AE: Gaussian Blur, Fill, Glow, Drop Shadow, Tint, the
  Transform effect, a Checkbox Control, a Dropdown Menu Control, Trim Paths,
  and Rectangle Size.
- Wave and Seq loop seamlessly over their periods, and the leader loops
  with them.
- Unsupported or unmatched properties are skipped, reported, and left
  unchanged. No generated expression ever shows an error.
- Create, Update, Bake, and Remove are each one undo step, and a forced
  mid-operation failure rolls back completely.
- v8 rigs and user expressions are never modified.
- The panel fits a narrow docked panel and a wide floating one.

### Open items

Verified in AE 26.5.4 (2026-12-12):

- The full self-test also passes with the project's expression engine set to
  Legacy ExtendScript (36/36 then; the JavaScript engine is the default).
- Hold keys on checkboxes built into other effects (Gaussian Blur's Repeat
  Edge Pixels, Drop Shadow's Shadow Only) are copied as Hold (self-test case).
- Speed (`tests/Cascade-Bench.jsx`, six wired properties per follower,
  script-side evaluation inside the keyed span): about 3.7 ms per follower
  per frame, linear: 10 followers 40 ms, 50 followers 175 ms, 100 followers
  374 ms per frame.

To verify in AE:

- From real use: whether proportional Scale/Opacity and additive Position feel
  right in intros and outros, and how often layout-pose detection guesses
  wrong.

Known issues:

- After a self-test run, AE once warned "Undo group mismatch". The harnesses
  no longer open an outer undo group around Cascade's own (2026-12-07); watch
  whether the warning comes back.
- The engine still lives in the panel file: library mode selects an API path
  instead of a UI-free engine beside the UI. Acceptable while the export list
  is stable; revisit if the AE tools move into one CEP panel.
