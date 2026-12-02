---
name: CNC tool suite direction
description: User's product direction and shared UI reference for additional CNC tools.
---
New tools sit alongside the Grid Gcode Generator and should use its UI as the starting point. The final piece will be an initial landing page where users select which tool to use; do not treat that future page as already implemented.

**Why:** The user explicitly requested consistency across their CNC tools and described the landing page as a later piece.

**How to apply:** Maintain the shared Only CNCs identity and compatible navigation when adding tools. For photo-based halftone work, provide light and dark preview backgrounds independently from tone inversion.

Automatic image recommendations must preserve physical output size and machining constraints, including hole limits, minimum material gap, border, bit angle and stock thickness.

**Why:** Visual fidelity alone is not a safe reason to relax user-selected machining limits. Recommendations can improve tones and packing without silently increasing plunge depths or reducing material bridges.

**How to apply:** Optimise image controls and spacing within existing constraints, disclose when limits restrict fidelity, and allow restoring the previous settings.
