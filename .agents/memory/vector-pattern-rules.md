---
name: Vector pattern geometry decisions
description: Physical scale, non-destructive effects and CNC-safe crop constraints for the sibling vector editor.
---

The vector tool is a separate sibling of Halftone, not its replacement. Do not add machine control, G-code, raster tracing or a collection landing page to this editor without a separate request.

**Why:** The user explicitly separated those products and excluded these features from the vector tool.

**How to apply:** Keep changes local to the vector artifact except sibling navigation.

Preserve source strokes and Bézier curves. Open cropping must never add connecting geometry; closed cropping must explicitly warn about boundary arcs and reject unsupported topology atomically. Unit changes are presentation-only, with SVG pixels at 96 per inch.

**Why:** These SVGs are used as cutting centerlines in downstream CAM; invisible clipping or invented closures can create unintended cuts.

**How to apply:** Validate actual exported coordinates, not just screenshots. Never replace cropping with a mask or expand strokes into outlines.

When multiple objects are aligned to the work-area centre, treat them as one collective group and retain their relative positions without creating a permanent group.

**Why:** The user explicitly requested collective centring rather than stacking every selected object at the centre.

**How to apply:** Use the combined visible pattern bounds and a common translation. Alignment moves complete live patterns and their fixed custom pivots together to preserve copies; ordinary source edits must still leave custom pivots fixed in document coordinates.

Tool explanations belong in pop-out help boxes, while short warnings about added cutting geometry remain visible.

**Why:** The user requested cleaner tool notes, but hiding every indication that an operation creates new cutting lines would undermine the CNC crop safety requirement.

**How to apply:** Collapse explanatory detail, not errors or the essential closed-crop warning.

For a single closed shape, the centre pivot and object rotation axis use the outline's area centroid, not its bounding-box midpoint. Multiple selections and groups retain their existing bounds-centred behavior.

**Why:** The user noted that odd-sided stars and polygons can have an off-centre silhouette within their bounds, making the default centre pivot visually wrong.

**How to apply:** Compute the closed path's Bézier area centroid for shape centres; keep selection geometry and multi-object group transforms bounds-based.

Keep primitive shapes live and parametric until the first actual node drag; then convert the edited source to a path while preserving its repeat effect.

**Why:** The user chose direct node editing without a conversion step, while keeping shape-specific controls available until the outline is changed.

**How to apply:** Show generated anchors immediately, but do not discard primitive parameters on selection or pointer-down alone.

Rectangular cropping uses the existing crop centre, starts with equal width and height, and allows users to unlock the dimensions for a rectangle.

**Why:** The user asked for both square and rectangular crop boundaries as an alternative to the circle.

**How to apply:** Keep the crop axis-aligned and preserve its centre while changing dimensions; continue to expose the separate open/closed mode and boundary option.

Vector-file import supports plain SVG and 2D DXF; EPS and Illustrator AI stay explicitly unsupported unless a small, reliable, license-compatible parser becomes available.

**Why:** Reliable EPS conversion adds a large copyleft runtime dependency, while AI files vary and only some contain extractable PDF-compatible vector data.

**How to apply:** Prefer editable source paths, preserve physical scale and curves, and give a clear SVG/DXF export path whenever a file or construct cannot be represented faithfully.

Warn when live repeats create whole vector paths that coincide; do not flag ordinary crossings or partial overlaps as duplicate vectors.

**Why:** The user wants to avoid duplicate cuts caused by repeated paths sitting directly on top of one another without warning on normal pattern intersections.

**How to apply:** Compare repeated path geometry direction-independently, show a non-blocking warning with the overlapping instance numbers, and let users adjust the repeat settings themselves.

The overlap warning's Fix action reduces the live copy count to the highest value before the first coincident instance.

**Why:** The user asked for an automatic fix such as changing 12 copies to 11 when the twelfth instance repeats an earlier vector.

**How to apply:** Keep the source and repeat transform unchanged, commit the safe count as one undoable edit, and clear the warning when the duplicate instance is removed.
