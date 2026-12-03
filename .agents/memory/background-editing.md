---
name: Background editing constraints
description: Why background removal stays local, reversible and separate from machining tone adjustments.
---
Background removal should remain browser-local, with an editable mask reviewed before applying and the original upload retained for restoring or reopening the selection.

**Why:** The user requested an automatic background estimate with manual corrections before removal. Local inference preserves the existing browser-only workflow without requiring users to send photos to an external processing API. Retaining the original prevents cumulative quality loss and lets Restore recover actual source pixels.

**How to apply:** Do not silently replace this with server-side photo uploads or destructive overwrites. Model assets can download on demand; make first-use loading and inference failures explicit, and keep manual mask editing available.

Removed transparent regions must remain uncut white stock after all brightness, contrast, gamma, blur and machining-inversion changes.

**Why:** Flattening transparency to white before tone adjustments alone can turn removed backgrounds dark again and generate unintended drilling holes.

**How to apply:** Preserve the source alpha separately and reapply it after tone processing. Applying or restoring a background mask must not change physical output dimensions, hole limits or bit settings.

Avoid first-use dependency discovery for the lazy-loaded ML worker in development.

**Why:** In browser verification, Vite discovered the worker's model library only after an image upload and issued a full reload, discarding the in-memory editing session.

**How to apply:** Pre-optimize worker-only dependencies at server startup rather than leaving discovery to the first editor launch. Do not assume a successful production build proves this development-preview behavior safe.
