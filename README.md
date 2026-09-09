# Cascade.jsx (v8)

Creates a staggered 2D wave across selected layers using Y, Scale, Rotation,
Opacity, or any combination.

## Quick start

1. Select at least two unlocked 2D visual layers.
2. Choose the properties, one of the five Order modes, and whether to Loop.
3. Click **Create**.
4. Adjust **Progress**, **Delay**, and the selected amount controls on
   **Cascade Controls**.

Select the Controls layer or any member to change the properties, Order, or
Loop setting with **Update**. Use **Bake** to turn the work-area result into
ordinary keyframes, or **Remove** to restore the animation beneath the live
rig.

## Order modes

- **Left → Right**
- **Right → Left**
- **Center → Out**
- **Edges → In**
- **Random**

Random keeps its assigned sequence during ordinary updates.

## Notes

Cascade v8 is 2D only. A selection containing a locked or 3D layer, an
unsupported layer, an existing Cascade member, or a property with an existing
expression is rejected without changing the selection.

Cascade v8 does not adopt older Cascade rigs. Use the matching earlier script
from this repository's Git history when an older project needs editing.
