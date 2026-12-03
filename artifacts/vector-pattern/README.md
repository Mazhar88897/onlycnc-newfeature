# Only CNCs · Vector Pattern Tool

A browser-only React/TypeScript editor at `/vector-pattern/`. The sibling Halftone Generator remains at `/` and `/halftone`.

## Workflow

1. Set the physical work area and coin guide. Geometry is stored in millimetres; switching mm/in/px changes measurements, not the drawing. SVG pixels use **96 px = 1 inch = 25.4 mm**.
2. Draw shapes or Pen paths, select objects, or edit individual anchors and relative Bézier handles.
3. Apply a live Transform to one source or a group. The source stays editable.
4. Expand when independent paths are needed. Expansion is optional before cropping or export.
5. Crop to the movable circular guide, then download the SVG.

Work is kept in browser memory, not an account or server. Export before closing or reloading.

## Geometry rules

- Paper.js runs in an isolated geometry scope. Source paths and relative cubic handles are serializable document data, separate from effects and editor overlays.
- Each repeat applies **scale and X/Y reflection about a fixed pivot, rotation about that pivot, then document-axis movement**. Copy `n` is the step matrix raised to `n`; the unmodified original appears exactly once. The nine-point pivot comes from the untransformed source bounds and follows source edits. A custom pivot is fixed in document coordinates and stays unchanged during source edits. “Use circle guide centre” copies the guide centre once rather than linking to it.
- Open Paths is the default crop. Intersections split each cubic with de Casteljau subdivision; only interior runs remain. No boundary arcs or connecting chords are added. Intact closed paths inside the circle stay closed.
- Closed Paths uses actual closed-contour intersection. This **adds cutting geometry along the circle**. Contributing open paths and self-intersecting contours are rejected atomically rather than connected arbitrarily. Use Open Paths for those inputs.
- Include boundary adds the circle exactly once, including when the intersection of an enclosing contour already produced that circle.
- Crop and expansion retain hidden subtrees, including hidden children of visible groups. Ungrouping a hidden group keeps its promoted children hidden, so it cannot introduce cutting paths into export.
- Circles/ellipses use Paper.js's standard cubic Bézier representation. Curves are never flattened into polylines.
- Export evaluates a copy of the visible document, bakes coordinates, and emits only stroke centerlines, `fill="none"`, physical width/height, and an explicit viewBox. It excludes guides, overlays, masks, raster content, and hidden sources. Strokes are never outlined.

## Limits

Per effect: 0–200 whole copies, scale 0.01%–1000% (use reflection for mirroring). Evaluation is capped at 12,000 paths, 150,000 nodes, 16 group levels and coordinate/handle magnitudes of 1,000,000 mm. Work areas are capped at 100,000 mm. Invalid/excessive operations return an explicit error without replacing the document.

SVG is geometry for CAM preparation, **not machine instructions**. Configure machining operations, material, tools, feeds and speeds in CAM and verify the toolpaths. No cutter compensation or machine-safety guarantee is provided.

## Development checks

```sh
pnpm --filter @workspace/vector-pattern test
pnpm run typecheck
```

Start the registered `artifacts/vector-pattern: web` workflow for the routed preview. Do not launch a second server.
