# Content Model contract

## Role of the default model

`seed/seed.json` is the canonical default Platform Content Model and regression seed for this repository.

It exists to exercise EmDash capabilities and Platform integration. It is **not** a schema that every client website must retain unchanged.

## Current reference model

The current Platform model exercises:

- `pages`;
- `posts` with `category`;
- `products` with `type`;
- `tag` shared across Posts and Products;
- Page content and Page Blocks;
- representative CMS structures/data needed by the reference application.

Services are not a default collection. A service can be represented as a Page until real use cases justify a separate identity, field set, archive/filter/query behavior, or lifecycle.

Do not add speculative collections/fields because a future industry might use them.

## Client models

A client may extend, specialize, or reduce the default model when its requirements justify it.

A model change is not complete until all affected consumers are aligned, including as applicable:

- generated EmDash types;
- route/query code;
- taxonomy routes;
- URL policy;
- search configuration;
- semantic components/adapters;
- seed/regression data;
- SEO/presentation behavior;
- verification.

Do not assume the canonical Platform's exact component inventory or reference layouts are mandatory just because the default seed contains a collection.

## Schema before presentation

Model fields should express data meaning, not the incidental layout of the current reference site.

Do not add a field only because one design mock needs a visual slot. Prefer composition/presentation unless the value has independent content meaning or editor lifecycle.

## Page templates and Blocks

The current Page domain supports a template distinction:

- `Default`: prose/content-oriented Page rendering.
- `Landing`: Blocks-driven Page layout rendering.

Do not make the template selector meaningless by rendering all layout paths identically without an explicit model decision.

Current Page Block types are:

- `hero`
- `feature_grid`
- `media_text`
- `stats`
- `faq`
- `cta`

`components/page/PageBlocks.astro` maps the EmDash block array to Page-domain renderers. The renderers live flat in `components/page/` and are exported through `@components/page`.

When adding a block type, add/update the model, generated type expectations, renderer, public manifest, relevant regression data, and verification together.

## Homepage

The current `/` route can consume a Page entry as an optional source of `layout` Blocks and combine it with other route-prepared data.

The homepage Page entry is not required to exist in the default seed. Absence of that entry is not a schema error and must not be documented as one.

The current homepage composition is reference-site art direction. It does not define how client homepages must be structured or which dynamic sections must exist.

## Generated types

Do not edit EmDash-generated type files manually.

Change the Content Model through the supported EmDash workflow, regenerate types, then update TypeScript consumers.

## Regression seed

Seed data should provide enough coverage to exercise the capabilities the canonical Platform claims to verify. Exact marketing copy, visual ordering, or reference-site content is not a contract.

When a capability is added or materially changed, add representative regression data when that data improves confidence. Do not inflate the seed merely to demonstrate every possible client shape.
