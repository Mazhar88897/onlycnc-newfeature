---
name: Grid Generator integration constraints
description: Preserve the original Grid tool's machining behaviour when maintaining the unified CNC toolbox.
---
Keep the imported Grid Generator's machining behaviour intact unless the user specifically requests a cutting change. Integration into the toolbox is not permission to redesign toolpaths or loosen setup checks.

**Why:** The user built the Grid Generator as a separate project and supplied its source to bring the three existing tools together, not to replace its tested cutting behaviour.

**How to apply:** Preserve the operator's pre-download setup acknowledgement, advisory spindle confirmations below 5,000 or above 26,000 RPM, and previews based on the emitted modal moves. The original project's rationale specifies a 10° ramp slope and clearance of 40% of depth per pass, with no arbitrary ramp-length cap; do not reinterpret those as defaults to optimise away.

Use internal links for the three tools in this project, not the former Grid project's development-preview address.

**Why:** The cross-project preview link became unavailable. The user wants all three tools to sit together as a CNC toolbox collection, publishable together.
