---
name: CNC tool suite direction
description: User's product direction and shared UI reference for additional CNC tools.
---
New tools sit alongside the Grid Gcode Generator and should use its UI as the starting point.

**Why:** The user explicitly requested consistency across their CNC tools.

**How to apply:** Maintain the shared Only CNCs identity and compatible navigation when adding tools. Keep the halftone preview workspace white in both preview modes; the preview toggle only inverts the image's black and white appearance, independently from machining tone inversion and export.

**Why the preview stays white:** The user replaced the earlier light/dark background request with “always keep the background white on both” so the button “just inverts the black and white on the image.”

Automatic image recommendations must preserve physical output size, maximum hole limit, the selected material-gap percentage, border, bit angle and stock thickness.

**Why:** Visual fidelity alone is not a safe reason to relax user-selected machining limits. The user approved expressing material gap as a percentage of pitch rather than a fixed physical gap.

**How to apply:** Optimise image controls and spacing within existing constraints and allow restoring previous settings. Preserve the selected gap percentage when pitch changes, including recommendations. The physical gap scales with pitch, so show it prominently in mm/in and explain that it must suit the stock. When converting existing settings, preserve their ratio rather than applying a new default.

Minimum hole size must always be zero; it is not a user-adjustable machining limit.

**Why:** The user explicitly said “min hole should always be zero” and requested removing that option to simplify the tool.

**How to apply:** Allow arbitrarily small positive holes from image tones and omit zero-size holes. Show only the full-auto Recommended Settings action, which can tune image settings, maximum hole size, spacing, and material gap together.

**Why:** The user asked to remove the two narrower recommendation buttons and leave only full auto, to simplify the path from image upload to a finished result.

Shared UI styling across all Only CNCs tools uses rounded section cards with uppercase section headers, sentence-case field labels, rounded buttons/inputs, and custom dark up/down chevron steppers on number fields (never native browser spinners).

**Why:** The user explicitly chose the rounded, cleaner look from the Feed and Speed Grid Generator paired with sentence-case field labels (to avoid wrapping on longer labels) and custom dark steppers like Spoilboard across all tools.

**How to apply:** Use this shared control language in every existing and new CNC tool so all tools feel like one cohesive product.
