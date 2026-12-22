# Cascade.jsx

Animate one layer, and Cascade makes the other selected layers copy that
animation one after another. Any keyed property works: position, scale,
opacity, effects, colors, shape sizes, trim paths, and more.

## Quick start

1. Animate one layer, the **leader**, with ordinary keyframes and easing.
2. Select it together with the layers that should follow it.
3. Choose **From** and **Loop** (and **Grid** or **Gaps** if you want them),
   then click **Create**.
4. Adjust **Delay** (frames between layers) on **Cascade Controls**.

The leader keeps its keys. Edit its keys or easing at any time and every
follower updates.

## Panel

- **From** sets where the motion starts: Left, Right, Center, Edges, Top,
  Bottom, Leader (outward from the leader), or Random.
- **Grid**: Off starts one layer after another. On finds the rows and columns
  the layers sit in and starts them by their distance from **From**: Left goes
  column by column, Top row by row, Center in rings, Leader outward from the
  leader's cell. One cell is one Delay. **X only** and **Y only** make Center,
  Edges, and Leader count just columns or just rows. Random ignores Grid.
- **Gaps**: Even keeps the same delay between neighbours. Growing starts tight
  and opens up, Shrinking does the reverse, and Tight ends is tight at both
  ends. The first and last layer keep their timing.
- **Loop**: Off plays once. Wave repeats each layer forever. Seq plays the
  whole sequence, then restarts it one Delay after the last layer finishes.
- **Create** becomes **Update** when a Cascade is selected. Update picks up
  newly keyed leader properties, changes to the four menus, and any extra
  layers you selected with the rig.
- **Bake** turns the work area into ordinary keyframes and removes the live
  rig. **Remove** restores the original layers.

The status area shows the leader and how many properties and layers are
wired. Hover it for details, such as properties that were skipped.

## How followers copy the leader

Followers copy the leader's change, not its values, so each layer keeps its
own place and look:

- Position, rotation, effect values, and similar properties move by the same
  amount as the leader.
- Scale, opacity, and rectangle or ellipse size change in proportion, so a
  layer at 50% opacity fades from 0 to 50.
- Colors, checkboxes, and dropdowns take the leader's exact value.

Cascade detects whether your animation ends at the layers' layout (an intro)
or starts there (an outro). If it guesses wrong, toggle **Start at layout** on
Cascade Controls.

## Notes

- Shape and mask paths, Source Text, Time Remap, and markers are not copied.
  A follower property that has its own expression, or that the follower does
  not have, is skipped and left unchanged.
- If a leader property has its own expression, such as `loopOut()`, followers
  copy its result and Cascade does not loop it.
- **Leader** on Cascade Controls can point at another layer. Matching
  properties follow it right away; click Update to rescan it.
- Grid reads the layers where they rest, not where they are at the current
  time. Short or shifted rows and small misplacements are fine; hover the
  status after Create to see the rows and columns it found. Layers with one
  shared parent are read in that parent's space, so a rotated grid works.
- Cameras, lights, and locked layers cannot join a Cascade.
- Older Cascade rigs are left untouched. Use the earlier script from this
  repository's Git history to edit them.
