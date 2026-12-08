---
name: upgrade-emdash
description: Upgrade EmDash and its Astro/Cloudflare compatibility set for platform-web-emdash with controlled evidence. Use when changing emdash, @emdash-cms/cloudflare, Astro, @astrojs/cloudflare, Wrangler, generated types, runtime/bootstrap integration, or when an upstream release may invalidate documented assumptions.
---

# Workflow

## Establish the upgrade baseline

Record the current Platform revision and current dependency resolution/lockfile state.

Read:

- `docs/architecture/current-architecture.md`
- contracts touched by the upstream surface being changed;
- the current upstream release/docs/source for changed APIs.

Do not rely on an old Project note as proof of current upstream behavior.

## Identify upstream touchpoints

Search for:

- EmDash query APIs and returned shapes/cache hints;
- EmDash UI primitives/types;
- `/_emdash/*` or other string-level internal URL coupling;
- `astro.config.mjs`;
- `src/live.config.ts`;
- `src/worker.ts`;
- seed schema and generated types;
- Cloudflare bindings/plugins/scheduled/runtime configuration.

## Upgrade deliberately

- Change the intended compatibility dependencies only.
- Regenerate/install using the repository's package-manager/lockfile policy.
- Do not introduce IntelCloud wrappers unless a real upstream instability/repeated knowledge warrants one.
- Remove obsolete IntelCloud compatibility code when upstream now owns the capability better.

## Re-check assumptions

Compare changed upstream behavior with contracts/docs. Update the evidence/contract only where semantics actually changed.

Pay special attention to URL/i18n semantics, cache hints, Blocks/seed schema, generated types, Admin/editing primitives, and Cloudflare runtime integration.

## Verification

Run the full source gate:

```powershell
pnpm verify:platform:strict
```

Then perform runtime smoke appropriate to the upgrade, including relevant cases such as:

- public routes;
- Admin and inline edit;
- Pages/Posts/Products/taxonomies;
- Blocks;
- search/menu/media;
- Comments/WidgetArea/upstream UI primitives;
- 404/500;
- Cloudflare runtime/bindings on staging.

Do not call the upgrade verified solely because the build passes.

## Report

Record the dependency change, upstream behavior changes discovered, IntelCloud code/docs removed or adapted, source gate result, runtime/staging evidence, and any unresolved compatibility risk.
