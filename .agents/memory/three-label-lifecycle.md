---
name: 3D label lifecycle
description: Non-obvious React/Three preview cleanup issue with nested DOM label roots.
---
Prefer scene-native labels for new Three.js previews rather than nested DOM-rendered labels when views frequently mount/unmount.

**Why:** The existing React/React Three Fiber/Drei combination emitted synchronous nested-root unmount warnings, then `removeChild` rendering errors when switching a configured spoilboard between 3D and 2D. Replacing its DOM labels with scene-native sprite labels passed browser checks for configured holes/recesses, view switching and camera presets.

**How to apply:** If adding new preview annotations, keep them inside the scene or the parent UI. If teardown errors recur, inspect nested React DOM roots before changing the physical geometry or machining logic. Dispose generated label textures when their scene is removed.
