# Dependency and Public API contract

## Aliases

The canonical aliases are defined by `tsconfig.json` and verified by the architecture verifier:

```json
{
  "@structure": ["./src/structure/index.ts"],
  "@components/*": ["./src/components/*/index.ts"],
  "@queries/*": ["./src/queries/*/index.ts"],
  "@layouts/*": ["./src/layouts/*"],
  "@site/*": ["./src/site/*"]
}
```

Use these aliases across owners. Use relative imports inside the same public owner when appropriate.

## Public manifests

- `src/structure/index.ts` is the public structure manifest.
- Each `src/components/<domain>/index.ts` is that domain's public manifest.
- Each public `src/queries/<capability>/index.ts` is that capability's public manifest.
- Manifest files re-export symbols only; they do not contain implementation logic.

For the canonical Platform, current component-domain `.astro`/`.ts` files are intentionally exposed through their domain manifest. Do not create naming tricks such as `_Component.astro` to bypass the manifest rule.

`queries/_shared/` is the explicit private exception. It has no public alias and may only be used from the query layer.

## Dependency matrix

| Caller | May depend on | Must not depend on |
| --- | --- | --- |
| `pages/` | queries, layouts, site, components, structure, EmDash | — |
| `layouts/` | queries, site, components, structure, EmDash | pages |
| `queries/` | EmDash query API, query-private helpers, public query capabilities | site, components, structure, layouts, pages |
| `site/` | components, structure, allowed EmDash presentation APIs/types | queries, layouts, pages |
| `components/` | structure, allowed component foundations, allowed EmDash presentation APIs/types | queries, site, layouts, pages |
| `structure/` | Astro/HTML/CSS-neutral implementation only | EmDash and every other `src/` layer |

## Component domains

Current foundation domains are:

- `content`
- `media`

Current application semantic domains include:

- `navigation`
- `page`
- `post`
- `product`
- `taxonomy`

Application domains do not import other application domains. Cross-domain composition belongs to the caller (`site/`, route, or another higher-level owner). Application domains may depend on foundation domains and `@structure`.

Do not promote a domain to "foundation" merely because two callers use it. Foundation status is an architectural decision because it changes the dependency graph.

## Query capabilities

A public query capability lives at `queries/<capability>/` with an `index.ts` manifest.

When one public query capability depends on another:

- import through `@queries/<capability>`;
- do not deep-relative-import another capability's implementation;
- do not create capability cycles.

Shared implementation that should not be callable outside the query layer belongs under `queries/_shared/`.

## EmDash imports

Dependency rules are responsibility-based, not package-name based.

- Routes/layouts/queries may use EmDash query APIs where appropriate.
- Components/site code may use EmDash types and presentation/UI primitives where appropriate.
- IntelCloud presentation code must not runtime-import EmDash query APIs.
- `structure/` must not depend on EmDash.

Do not create an IntelCloud wrapper only to hide an EmDash symbol.

## Site imports

`site/shell/shell-contract.ts` belongs to the site shell. Header/footer may use it through a relative type import.

`site/` may depend on reusable presentation (`components/`, `structure/`) and presentation-safe upstream APIs. It does not depend back on routes, layouts, or query capabilities.

## Enforcement

`platform-architecture.config.mjs` and `verify-platform-architecture.mjs` enforce the machine-checkable subset of this contract.

Do not weaken a verifier to make a new implementation pass unless the contract itself is intentionally changing.
