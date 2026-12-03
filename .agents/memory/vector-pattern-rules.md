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
