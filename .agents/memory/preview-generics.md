---
name: Preview component generics
description: Development-only instrumentation can break explicit JSX generic syntax.
---
Prefer inferred generic props instead of explicit type arguments in JSX component tags when using the development preview instrumentation.

**Why:** A valid generic component invocation passed TypeScript but the preview instrumentation inserted attributes before its type argument, creating a Babel parse error.

**How to apply:** When TypeScript succeeds but the preview reports an unexpected token near an instrumented JSX tag with a type argument, remove the explicit argument and let typed props infer it.
