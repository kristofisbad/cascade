# Cascade v8 simplification plan

## Status

The v8 implementation is code-complete. The automated smoke and syntax checks
pass. The focused order self-test also passes in After Effects 26.3. The first
comprehensive host run passed 55 of 58 cases; its three failures exposed two
AE scripting-harness assumptions (trailing zeroes on 2D values and invalidated
property wrappers after Effect Controls change), which are corrected pending a
rerun. Final acceptance still requires that rerun and the manual panel
checklist below.

The implementation agent must read `AGENTS.md`, this plan, `README.md`,
`Cascade.jsx`, and every file under `tests/` before changing behavior. Keep
this plan updated as milestones are completed. Do not add features or controls
without a new user decision.

## Objective

Turn Cascade into a smaller 2D After Effects stagger tool with a compact panel,
short names, five useful spatial order modes, and no legacy or 3D code.

Keep the dependable live-rig workflow: create a wave, edit its timing and
amounts in Effect Controls, update its structure from the panel, bake the work
area to ordinary keys, or remove the rig and restore the original animation.

## Approved product decisions

These decisions are requirements.

1. Cascade is a 2D-only tool.
2. Remove all 3D Position and Scale behavior.
3. Remove all StaggeredWaveAnimator and pre-v8 Cascade discovery, removal,
   baking, and migration code.
4. Do not migrate old rigs. The previous script remains recoverable from Git
   when an old project needs it.
5. Keep Y, Scale, Rotation, and Opacity as the four animatable properties.
6. Rename Position to `Y` because the feature creates vertical movement.
7. Keep combined 2D Position and separated Y Position support.
8. Keep exactly five order modes: `Left → Right`, `Right → Left`,
   `Center → Out`, `Edges → In`, and `Random`.
9. Remove `Layer order` completely from the UI, metadata, algorithms, tests,
   and documentation.
10. Replace the order arrow controls with one native dropdown.
11. Keep Loop and one-time entrance behavior.
12. Keep Update, Bake, Remove, multiple independent rigs, ownership, rollback,
    and one-step Undo.
13. Rename the actions to `Create`, `Update`, `Bake`, and `Remove`.
14. Rename `Loop continuously` to `Loop`.
15. Remove the permanent instruction and `Animate` heading.
16. Hide `Bake` and `Remove` until a current rig is selected.
17. Remove the Remove confirmation.
18. Keep one short Bake confirmation because Bake writes keys and removes the
    live rig.
19. Use one-line visible statuses, with a tooltip only when more detail is
    useful.
20. Rename creative Effect Controls to `Progress`, `Delay`, `Y`, `Scale`,
    `Rotation`, and `Opacity`.
21. Create only the amount controls selected by the user.
22. Keep one `Cascade Link` Layer Control on each member. It provides a robust
    controller reference after layer renaming or reordering.
23. Do not add presets, advanced sections, custom drawing, polling, or new
    settings.

## Scope

### Included

- A compact Create state for two or more unrigged 2D layers.
- A compact Rig state for one selected current Cascade rig.
- Four independently selectable animated properties.
- Five spatial ordering algorithms.
- Continuous looping and one-time entrance motion.
- A guide Shape controller with user-relevant creative controls.
- One Layer Control link on each member.
- Native keyframes and values beneath owned expressions.
- Combined Position and separated Y Position.
- Structural Update without losing controller animation.
- Work-area Bake with reduced keys.
- Safe Remove that restores the underlying animation.
- Updated smoke tests, AE tests, order tests, README, and project instructions.

### Excluded

- 3D layers, Z Position, three-component Scale, Orientation, and X/Y Rotation.
- Cameras or camera-aware behavior.
- Layer order.
- StaggeredWaveAnimator and pre-v8 Cascade compatibility.
- Adding or removing rig members after creation.
- Horizontal Position animation.
- Arbitrary properties, presets, saved panel state, or per-member settings.
- Background polling.

## Final panel contract

Use native ScriptUI controls. There are two useful states and no tabs,
collapsible sections, or advanced controls.

### Create state

```text
Cascade

☑ Y          ☐ Scale
☐ Rotation   ☐ Opacity

Order  [ Left → Right ▼ ]
☑ Loop

[ Create ]

3 layers ready.
```

`Y` is selected by default. The other properties are off. `Loop` is on and
`Left → Right` is selected by default.

Do not show `Select 2+ layers` or `Animate` as permanent labels. Selection
guidance belongs in the status line.

### Rig state

```text
Cascade

☑ Y          ☐ Scale
☐ Rotation   ☐ Opacity

Order  [ Left → Right ▼ ]
☑ Loop

[ Update ]
[ Bake ] [ Remove ]

3 layers.
```

Selecting the controller or a member of exactly one healthy v8 rig loads its
properties, order, and Loop state. `Bake` and `Remove` are visible only here.

### Invalid and mixed states

- No active composition: disable mutation controls and show `Open a comp.`
- Fewer than two unrigged layers: disable Create and show `Select 2+ layers.`
- Mixed rigs or a rig plus unrelated layers: disable mutation and show
  `Select one Cascade.`
- Missing or ambiguous current ownership: show `Rig is incomplete.` and allow
  only an operation proven safe.
- Any 3D target in Create: change nothing and show `3D is unsupported.`
- Old comments and expressions: never adopt or overwrite them.

### Layout rules

- Keep properties in a compact 2x2 checkbox grid.
- Use one `Order` label and one dropdown; delete the arrow buttons.
- Use one full-width `Create` or `Update` button.
- Put `Bake` and `Remove` in one equal-width row in Rig state.
- Keep status to one visible line.
- Reduce the current large minimum panel height after testing docked layout.
- Use tooltips for units and longer refusal details.

## Exact labels

Use exactly:

- `Y`
- `Scale`
- `Rotation`
- `Opacity`
- `Order`
- `Left → Right`
- `Right → Left`
- `Center → Out`
- `Edges → In`
- `Random`
- `Loop`
- `Create`
- `Update`
- `Bake`
- `Remove`

Retire `Animate`, `Position`, `Layer order`, `Animate layers`,
`Update animation`, `Loop continuously`, and `Keep result`.

## Status and dialog contract

Prefer these visible messages:

- `Open a comp.`
- `Select 2+ layers.`
- `3 layers ready.`
- `Choose a property.`
- `3 layers created.`
- `3 layers updated.`
- `3 layers.`
- `Select one Cascade.`
- `3D is unsupported.`
- `Rig is incomplete.`
- `3 layers baked.`
- `3 layers removed.`
- `Cascade was not changed.`

Successful actions must not append tutorial sentences. Expected validation
failures should use status plus tooltip instead of an alert. Keep alerts for
unexpected exceptions when status cannot communicate enough information.

Remove has no confirmation. Bake may show exactly one short confirmation:

```text
Bake the work area and remove the live rig?
```

Cancel changes nothing and reports `Bake cancelled.`

## Order contract

Store stable IDs rather than dropdown indexes:

| ID | Label | Behavior |
| --- | --- | --- |
| `left` | `Left → Right` | Visible comp-space X ascending, then Y, then Timeline index. |
| `right` | `Right → Left` | Visible comp-space X descending, then Y, then Timeline index. |
| `center` | `Center → Out` | Distance from group bounds center, nearest first. |
| `edges` | `Edges → In` | Distance from group bounds center, farthest first. |
| `random` | `Random` | One unique random step per member. |

Use current-frame visible bounds centers for Shape and Text layers. Retain the
safe anchor or Position fallback for other supported 2D visual layers. Keep
Timeline index as the final deterministic tie-break.

Generate Random once on Create and store its steps. Update must preserve the
same random steps while Random remains selected. Delete every Layer-order
branch and do not remap an old numeric order to a new v8 mode.

## Motion contract

Keep the current motion model:

- `Progress` receives keys of 0 at the current frame and 100 one second later.
- Key spacing controls duration; interpolation controls the motion curve.
- `Delay` is measured in frames and defaults to 4.
- Each member samples Progress later according to its stored step.
- Loop travels out and back continuously.
- With Loop off, motion starts at the chosen amount and settles once.
- Update preserves custom Progress keys and animated amount controls.

Keep current default amounts:

- `Y`: 50 pixels.
- `Scale`: 10 percent relative change.
- `Rotation`: 30 degrees.
- `Opacity`: -50 percentage points, clamped to 0–100.

Properties may be combined. Expressions must use native `value` as their base
so ordinary keyframes remain active beneath the rig.

## 2D-only contract

Create and Update targets must have `threeDLayer === false`.

- Combined Position returns exactly `[x, y]`.
- Separated Position writes only Y Position and leaves X untouched.
- Scale returns exactly two components.
- Rotation uses native 2D Rotation.
- Opacity remains scalar and clamped.
- No expression contains a three-component Position fallback.
- No production helper preserves, generates, or tests Z values.

Reject a mixed Create selection atomically when any selected target is 3D.
Update also rejects atomically if a member was converted to 3D. Rejection must
leave expressions, effects, metadata, comments, keyframes, and selection
unchanged.

Keep 2D parenting correct by adding motion in the target's native property
space. Do not add parent or camera compensation.

## Generated AE resources

### Controller

Create one source-free guide Shape layer named `Cascade Controls`, using a
numeric suffix when needed. Do not add shape contents, masks, markers, or
visible artwork.

Its Effect Controls appear in this order:

1. `Progress`
2. `Delay`
3. Selected amounts in fixed order: `Y`, `Scale`, `Rotation`, `Opacity`.

Only selected amount controls exist. Never expose version, order, Loop, step,
member count, IDs, or diagnostics as Effect Controls.

### Members

Each target receives one uniquely named `Cascade Link` Layer Control plus
owned expressions for selected properties. This is the only generated
technical Effect Control allowed on a member. Store step, order, Loop, and IDs
in owned comments and expression literals.

## Ownership and old rigs

Use new v8 markers:

```text
// Cascade:v8:<instance-id>:<property-id>
CascadeRig:v8;...
```

Use stable property IDs `y`, `scale`, `rotation`, and `opacity`, plus stable
order IDs from the order table. Do not persist array positions.

Recognize only complete v8 ownership for Update, Bake, and Remove. Delete
`LEGACY_EXPRESSION_PREFIX` and all StaggeredWaveAnimator branches. Do not
migrate v7 comments or expressions.

An old or unknown expression occupying a property is protected like a user
expression: Create refuses to overwrite it. This refusal is a safety rule,
not legacy support. Old projects can use the v7 script from Git.

## Create and Update

Create requires an active comp, at least two selected unlocked 2D layers, at
least one chosen property, expression-capable properties with no existing
expressions, Layer Control support, and no current v8 membership.

Validate the complete selection before opening the undo group. Create is
atomic: restore every expression, comment, link, selection state, and
controller resource if anything fails. On success select the controller and
Progress, enter Rig state, and show the short created status.

Keep Update because it changes properties, order, and Loop without losing
custom Progress or amount animation. Update may add or remove owned property
expressions and matching amount controls, rewrite owned expressions, change
stored order/steps, and recreate a missing untouched link.

Update must preserve native target keys and values, Progress keys and timing,
animation on retained amount controls, user comments, unrelated effects,
names, layer order, labels, switches, and parenting. It refuses atomically for
ambiguous ownership, duplicate managed controls, redirected or animated links,
incompatible effects, or a 3D member.

## Bake and Remove

Keep work-area Bake with the current reduced-key strategy. Capture the exact
v8 instance before confirmation, sample frame boundaries, refuse unsafe sample
counts and original keys inside the range, preserve adjacent keys, reduce
redundant samples, verify the result, and fall back to dense keys only when
required. Remove the live rig only after all baked properties validate. Restore
everything on failure and use one undo group.

Remove acts immediately on one current v8 rig. It clears only expressions and
links proven to belong to that instance, preserves native keys and values,
removes only the owned metadata line, and deletes the controller only when it
contains generated content alone. Preserve user-added controller content and
ambiguous or edited links instead of guessing. Restore lock states, select the
members, make repeated Remove harmless, and use one undo group.

Bake and Remove support v8 rigs only.

## File-by-file work

### `Cascade.jsx`

- Change product, expression, metadata, and test API versions to v8.
- Delete legacy constants, discovery, UI, Remove, and Bake branches.
- Replace numeric order indexes with stable IDs and remove Layer order.
- Replace order arrows and value text with one dropdown.
- Remove the instruction and Animate heading.
- Rename panel actions and generated controls exactly as specified.
- Add atomic 3D rejection and reduce Position/Scale output to 2D.
- Preserve separated Y handling, ownership, rollback, and safe links.
- Remove the Remove confirmation and shorten Bake confirmation and statuses.
- Toggle finishing-row visibility by panel state and reduce minimum height.
- Keep event-driven refresh; do not add hover behavior or polling.

### `tests/cascade_smoke.js`

- Update v8 markers, property IDs, names, and expression fixtures.
- Remove StaggeredWaveAnimator assertions.
- Test five stable order IDs and assert Layer order is absent.
- Test combined Y, separated Y, Scale, Rotation, and Opacity output.
- Assert Position and Scale expressions contain no 3D branch.
- Assert old and unrelated expressions cannot be overwritten.
- Assert the dropdown and compact labels exist and arrows do not.
- Assert Remove has no confirmation and Bake has the short confirmation.
- Preserve structural checks for atomic rollback, links, Undo, and no polling.

### `tests/Cascade-Order-SelfTest.jsx`

- Replace numeric order indexes with stable IDs.
- Delete the Layer-order test.
- Cover all five retained algorithms, unique steps, and deterministic ties.
- Verify Random remains unchanged on ordinary Update.
- Keep transformed 2D parent, animated-position, and visible-center coverage.
- Remove 3D fixtures and branches.

### `tests/Cascade-SelfTest.jsx`

- Update all fixtures to v8 names and metadata.
- Delete legacy removal/Bake and 3D success tests.
- Add atomic 3D Create and Update rejection tests.
- Verify old expressions are never overwritten.
- Keep meaningful Create, Update, multiple-rig, link, ownership, Remove, Bake,
  locked-layer, separated-Y, parented-2D, and fallback coverage.
- Verify exact generated control names/order and absence of unselected amounts.

### `README.md` and `AGENTS.md`

- Document v8, 2D-only behavior, exact labels, five orders, Progress, Delay,
  Loop, Update, Bake, Remove, and the old-rig Git fallback.
- Correct the README claim that locked targets are skipped; unsafe selections
  are rejected atomically.
- Remove the stale deleted-local-legacy-copy wording from `AGENTS.md` and state
  that this standalone repository is canonical.

## Implementation sequence

1. [x] Update tests to encode v8 ownership, five orders, 2D refusal, short
   labels, and compact states.
2. [x] Introduce v8 markers and stable property/order IDs.
3. [x] Remove legacy, Layer-order, and 3D production code.
4. [x] Simplify expression generation while preserving native animation.
5. [x] Build the compact Create/Rig UI and rename controls.
6. [x] Revalidate Update, Bake, Remove, rollback, and multiple-rig safety in
   the automated suites.
7. [x] Update README and AGENTS.md and remove dead helpers without unrelated
   reformatting.
8. [ ] Run both in-app tests and the manual After Effects checklist. Automated
   validation and repository backup are part of the implementation handoff.

## Automated acceptance matrix

Tests must prove:

- Create requires two layers and one property;
- locked, 3D, already-rigged, unsupported, and expression-occupied targets are
  rejected atomically;
- one source-free guide controller is created;
- it has Progress, Delay, and only selected amounts in exact order;
- default Progress and Delay values are correct;
- all five orders produce complete unique steps and Layer order is absent;
- Random remains stable on ordinary Update;
- Y works for combined and separated Position;
- Scale is two-dimensional; Rotation and Opacity remain correct;
- property combinations coexist;
- Loop and one-time motion remain correct;
- Progress and amount animation survive Update;
- adding/removing owned properties preserves native keys;
- multiple rigs remain independent;
- renaming/reordering layers does not break Cascade Link;
- missing untouched links can be recreated, while redirected, animated, or
  duplicate resources are never guessed;
- Remove restores original animation and preserves user content;
- Bake reduces safe motion, preserves adjacent keys and lock states, and rolls
  back failures;
- old resources are not adopted or overwritten;
- the panel has exact labels, one order dropdown, no Layer order, no order
  arrows, no legacy actions, no custom drawing, and no polling.

## Manual After Effects checklist

1. Test the compact floating and docked panel at narrow and wide sizes.
2. Confirm no permanent instruction or Animate heading appears.
3. Create Y, Scale, Rotation, Opacity, and combined rigs on 2D layers.
4. Verify exact controller control names and order.
5. Test all five orders on horizontal, scattered, and overlapping layers.
6. Confirm Layer order is absent and Random survives Update.
7. Test Loop on/off, edited Progress keys, and animated amounts.
8. Update a rig through a selected controller and selected member.
9. Rename and reorder controller/member layers and verify links remain healthy.
10. Test combined Position, separated Y, rotation, scale, and 2D parenting.
11. Verify mixed 3D Create and converted-member Update both change nothing.
12. Verify an old rig is not adopted or overwritten.
13. Remove directly, then Undo once and confirm the live rig returns.
14. Cancel and complete the one-line Bake confirmation; compare baked motion.
15. Confirm visible statuses remain one line.
16. Confirm no generated effects exist beyond controller creative controls and
    one Cascade Link per member.

## Verification commands

```bash
node tests/cascade_smoke.js
cp Cascade.jsx /tmp/Cascade-main.js
node --check /tmp/Cascade-main.js
cp tests/Cascade-SelfTest.jsx /tmp/Cascade-selftest.js
node --check /tmp/Cascade-selftest.js
cp tests/Cascade-Order-SelfTest.jsx /tmp/Cascade-order-selftest.js
node --check /tmp/Cascade-order-selftest.js
```

Also run both self-tests inside After Effects and record their pass counts.

## Completion criteria

Implementation is complete only when:

- Cascade accepts only 2D layers;
- legacy code and Layer order are absent;
- the dropdown contains exactly five orders;
- the panel matches the compact Create and Rig contracts;
- generated controls use the exact short names and order;
- only selected amount controls are created;
- retained Create, Update, Loop, Bake, Remove, ownership, rollback, and
  multiple-rig behavior passes automated and manual validation;
- Remove has no confirmation and Bake has one short confirmation;
- statuses are concise and actionable;
- README and AGENTS.md match the final product;
- the implementation is committed and pushed.

## Out of scope

Do not add Layer order, vertical order modes, selection-order tracking, 3D,
legacy migration, horizontal movement, arbitrary properties, presets,
per-layer controls beyond Cascade Link, custom rendering, or background sync.
