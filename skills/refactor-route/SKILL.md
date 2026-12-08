---
name: refactor-route
description: Refactor an Astro route in platform-web-emdash while preserving request lifecycle, required/optional query semantics, HTTP status, cacheHint application, SEO, URL/locale policy, inline-edit metadata, and the boundary between route orchestration and site presentation. Use when simplifying or reorganizing pages/*.astro without changing intended behavior.
---

# Workflow

## Load context

Read:

- `docs/contracts/data-flow.md`
- `docs/contracts/dependency-and-public-api.md`

Read the relevant site/component/query README only for owners touched by the refactor.

## Inventory the route before editing

Record:

- params/query/cursor handling;
- required content and optional enhancements;
- direct EmDash calls and shared query capabilities;
- every returned `cacheHint`;
- 404 vs 500 branches;
- SEO inputs;
- URL/locale preparation;
- `entry.edit` propagation;
- composition/component props.

## Refactor by responsibility

- Keep request-specific orchestration in the route.
- Promote I/O into `queries/` only when shared knowledge/coupling justifies it.
- Move page-level art direction into `site/compositions/` when it is already an established owner or when a real reuse/clarity need justifies it.
- Keep semantic reusable rendering in `components/`.
- Use `structure/` only for neutral geometry.

Do not add `features/` or `orchestration/` just to make the route shorter.

Do not copy a current reference composition into a new route as if it were the canonical design. Reuse semantic/structural contracts, not art direction by default.

## Preserve behavior

- Missing required content remains 404.
- Required query failure remains server error.
- Explicit optional enhancement failure may log and degrade.
- Preserve all relevant cache dependencies.
- Preserve SEO/public URL behavior.
- Preserve inline edit metadata.

## Verification

```powershell
pnpm verify:architecture:strict
pnpm typecheck
pnpm build
```

Smoke the affected route for behavior that static checks cannot prove.

## Report

Summarize ownership changes, preserved lifecycle behavior, any promoted query/component, and verification/runtime evidence.
