---
name: evolve-content-model
description: Change the canonical EmDash Content Model in platform-web-emdash, including seed collections, fields, taxonomies, Page Blocks, or their consumers. Use when editing seed/seed.json or when a model change requires generated types, routes, search, URL/taxonomy behavior, components, and regression coverage to stay aligned.
---

# Workflow

## Load context

Read `docs/contracts/content-model.md`. Read `docs/contracts/data-flow.md` when route/query behavior changes.

## Classify the change

Determine whether the requested schema is:

- a default Platform capability;
- a client-specific extension/reduction;
- or only a presentation need that should not become schema.

Do not add a default field/collection merely because one reference design needs a visual slot.

## Trace consumers before editing

Search for:

- generated type assumptions;
- routes/queries reading the model;
- taxonomy routes;
- URL policy;
- search configuration;
- component adapters/renderers;
- SEO behavior;
- verifier/seed assumptions.

## Page Blocks

When adding/changing a block:

- update the seed schema;
- update the Page-domain renderer in the same change;
- keep current block renderers flat in `components/page/` and exported through `@components/page`;
- update generated type expectations and representative regression data;
- do not make reference homepage section order part of the block contract.

## Homepage

Do not require the default seed to contain a homepage Page entry solely because `/` can consume one. In the current reference implementation that entry is optional.

## Generated types

Do not edit EmDash-generated type files manually. Regenerate through the supported Compatibility Set workflow after the model changes.

## Verification

```powershell
pnpm seed:validate
pnpm verify:architecture:strict
pnpm typecheck
pnpm build
```

Run a fresh bootstrap/generated-type workflow and runtime smoke when the change affects real CMS behavior.

## Report

List the model change, all affected consumers, generated-type result, verification result, and any client-only aspects intentionally kept out of Platform.
