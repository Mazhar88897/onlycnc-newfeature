---
name: Spoilboard product rules
description: User-confirmed physical layout and collision handling rules for the spoilboard tool.
---
Surfacing overhang is **25% of surfacing bit diameter on every edge**, not the earlier proposed 120% rule. A 20 mm bit adds 5 mm per edge; a 400 × 400 mm board has a 410 × 410 mm surfacing boundary.

**Why:** The user explicitly confirmed this rule and rejected the earlier suggestion.

**How to apply:** Preserve this interpretation in UI, geometry, exports and safety copy. An overhang boundary does not guarantee safe travel or cutter coverage.

General measurements reference the selected starting corner. The dog-hole L **always starts at physical bottom-left** regardless of that selection; positive X/Y move right/up. Linked 50 mm offsets mean +50 mm on both axes, with separate adjustment available.

**Why:** The user explicitly separated the dog-hole L reference from general origin selection.

**How to apply:** Never mirror or relocate the dog-hole L when changing general origin.

Highlight track-intersecting holes and recommend spacing changes, or let the maker explicitly remove affected holes. Never silently remove or move them.

**Why:** The user required an explicit decision for track collisions.

**How to apply:** Keep exclusions visible, reversible and reconciled after layout edits; collision checks include head-recess radii.

Use the Fusion reference's physical appearance: long strips, narrow recessed tracks, visible board thickness and actual openings/counterbores, not colored flat lines.

**Why:** The user explicitly supplied this visual reference for the spoilboard preview.

**How to apply:** Keep preview depth assumptions illustrative and separate from machining instructions.

Automatic hole spacing must centre patterns within the usable board/strip area, keep X and Y pitches independent, and honour the user's minimum material web beyond the widest hole or recess. Do not push layouts toward edges to escape collisions.

**Why:** The user rejected edge-biased, visually unbalanced hole placement and asked for a configurable minimum edge distance.

**How to apply:** Use symmetric safe margins and preserve counts and pattern orientation; if a balanced safe layout cannot resolve overlaps, make no change and explain why.

For combined operation layers, offer DXF with named layers as the cross-app format; retain SVG downloads as an option.

**Why:** The user tested the grouped SVG in Carveco and Adobe Illustrator, and both showed it as one layer. Their workflow requires independently selectable operation layers.

**How to apply:** Keep each spoilboard operation on a clearly named DXF layer, preserve the selected origin and units, and do not claim cross-app layer compatibility without validation in the target applications.
