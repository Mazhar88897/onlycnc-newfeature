---
name: CNC tool suite direction
description: User's product direction and shared UI reference for additional CNC tools.
---
New tools sit alongside the Grid Gcode Generator and should use its UI as the starting point. The final piece will be an initial landing page where users select which tool to use; do not treat that future page as already implemented.

**Why:** The user explicitly requested consistency across their CNC tools and described the landing page as a later piece.

**How to apply:** Maintain the shared Only CNCs identity and compatible navigation when adding tools. For photo-based halftone work, provide light and dark preview backgrounds independently from tone inversion.

Automatic image recommendations must preserve physical output size, maximum hole limit, the selected material-gap percentage, border, bit angle and stock thickness.

**Why:** Visual fidelity alone is not a safe reason to relax user-selected machining limits. The user approved expressing material gap as a percentage of pitch rather than a fixed physical gap.

**How to apply:** Optimise image controls and spacing within existing constraints and allow restoring previous settings. Preserve the selected gap percentage when pitch changes, including recommendations. The physical gap scales with pitch, so show it prominently in mm/in and explain that it must suit the stock. When converting existing settings, preserve their ratio rather than applying a new default.

Minimum hole size must always be zero; it is not a user-adjustable machining limit.

**Why:** The user explicitly said “min hole should always be zero” and requested removing that option to simplify the tool.

**How to apply:** Allow arbitrarily small positive holes from image tones and omit zero-size holes. Keep only the combined Recommended Settings action; the user removed the image-only action to avoid confusion.
