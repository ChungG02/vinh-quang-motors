# Current architecture

## Purpose

`platform-web-emdash` is a standalone EmDash/Astro application that acts as the canonical IntelCloud web platform and a reference implementation. It standardizes technical ownership, data flow, reusable APIs, locale behavior, layout grammar, and verification.

It does **not** standardize client art direction. The current default website is an executable test surface, not the target visual design for future clients.

## Responsibility map

```text
src/
├── pages/          shared request lifecycle and route orchestration
├── layouts/        document/global shell orchestration
├── queries/        promoted shared I/O knowledge
├── site/           expected site-specific policy and presentation
├── components/     reusable semantic presentation
├── structure/      neutral geometry/topology grammar
├── styles/         shared tokens and default theme
├── live.config.ts  EmDash runtime-defined integration
└── worker.ts       Cloudflare runtime-defined entry point
```

No root `features/`, `orchestration/`, `utils/`, `sites/*`, workspace topology, or physical per-locale route tree is part of the current architecture.

## Dependency direction

```text
pages ──────► queries
  │             │
  ├────────► layouts
  ├────────► site ─────► components ─────► structure
  ├────────► components                 ▲
  └────────► structure                  │
                layouts ────────────────┘
```

`queries/` is data-side code and must not depend on presentation. `site/`, `components/`, and `structure/` are presentation/policy code and must not own custom EmDash queries. `layouts/` may own global document/shell I/O and must pass presentation-ready data down to `site/shell/`.

The precise import matrix is owned by `docs/contracts/dependency-and-public-api.md` and enforced in part by `scripts/verify-platform-architecture.mjs`.

## Shared locale routing

The canonical Platform uses one root route implementation for every enabled locale.

`astro.config.mjs` owns the enabled locale set and a public route registry. The `localizedPublicRoutes()` integration uses Astro's public route injection API to register non-default-locale aliases that point to the same root route entrypoints.

Current localized public route families include Home, Posts, Pages, Products, Category, Tag, Type, Search, and RSS. The canonical topology therefore keeps `src/pages/en/` and `src/pages/zh/` absent.

A site with one locale uses the same architecture: when no non-default locale is enabled, the integration injects no additional routes.

## Locale flow

Request locale is derived from `Astro.currentLocale` and normalized by `src/site/config/locale.ts`.

The resolved locale flows into:

- content/listing/single-entry queries;
- taxonomy queries and term enrichment;
- search and RSS;
- public URL generation;
- Platform-owned message vocabulary;
- global shell/menu preparation;
- language navigation and content translation links;
- `<html lang>` and SEO/document integration.

`src/site/config/url-policy.ts` is the only owner of public content/taxonomy route construction. `src/site/config/messages.ts` owns Platform UI vocabulary. `src/site/config/locale-navigation.ts` owns language-navigation policy but consumes URL policy rather than defining competing public paths.

## Request lifecycle

A normal request follows this ownership model:

1. A route parses route/query state and resolves `Astro.currentLocale`.
2. The route calls EmDash directly for route-local I/O or calls a promoted capability in `queries/`, passing locale where the upstream API supports it.
3. The route distinguishes missing content, required-query failure, optional enhancement failure, and locale fallback that is not acceptable for a strict public URL.
4. The route/document owner applies available cache dependencies.
5. The route prepares SEO, locale-aware URLs, messages/presentation data, and component props.
6. `Base.astro` handles document/global shell integration, exact-locale menu policy, footer widget preparation, and content translation navigation.
7. A site composition and semantic components render prepared data.
8. `structure/` provides neutral geometry where useful.

Presentation may use EmDash UI primitives at an integration boundary. That does not change the rule that IntelCloud presentation code does not add custom query ownership.

## Public locale strictness

EmDash can expose useful locale fallback behavior internally, but the IntelCloud public layer is intentionally stricter.

- A localized content detail route must not silently render another locale when the requested translation does not exist.
- `primary` and `footer` shell menus render only when an exact menu row exists for the request locale.
- Content-detail language navigation uses real published translation siblings and their real slugs.
- Site-specific content without a translation identity is not auto-translated by the Platform.

This strictness makes missing translation coverage explicit instead of presenting fallback content as if it belonged to the requested locale.

## Site layer

`site/` is an expected-divergence surface, not a generic container for every client change.

Current owners:

- `site/config/`: URL, locale, Platform messages, and language-navigation policy.
- `site/shell/`: header/footer, localized footer widgets, and the local shell props contract.
- `site/compositions/`: page-level presentation separated from request lifecycle.

The current composition files exist to exercise the canonical Platform. Their layouts, copy, section order, and component combinations are **not architectural standards**. Client delivery may replace or significantly rewrite them while preserving route/data/import/locale contracts.

Client-specific technical code still belongs to its technical owner. A client-only query is still a route/query concern; it does not move under `site/` merely because only one client uses it.

## Shell and widgets

`Base.astro` owns global identity/menu/widget I/O and applies available cache hints. `SiteHeader.astro`, `SiteFooter.astro`, and `LocalizedWidgetArea.astro` receive prepared props and do not add custom query ownership.

The current strict multilingual footer policy is deliberately conservative:

- content widgets render only for the default locale because upstream widget content has no translation group;
- menu widgets render only when the referenced menu has an exact locale row;
- the direct `footer` menu widget is not rendered twice when Footer Navigation already owns it;
- component widgets stay omitted from the strict multilingual footer until a locale-aware renderer/contract exists.

This is a compatibility boundary, not a claim that every future widget type must follow the same policy.

## Components

`components/` contains reusable semantic presentation. Current domains are implementation inventory, not a promise that every client must retain every domain.

- Foundation domains: `content`, `media`.
- Current application domains: `navigation`, `page`, `post`, `product`, `taxonomy`.

Application domains do not import each other. They may use foundation domains and `@structure`.

## Structure

`structure/` is a deliberately small neutral layout grammar. Its primitives are selected by geometry/topology rather than content semantics. The grammar contract lives in `docs/contracts/structure-grammar.md`; the API reference lives in `src/structure/README.md`.

The grammar is reusable. The way the default reference site combines primitives is not.

## Queries

`queries/` contains shared I/O knowledge that has been promoted from route-local code because reuse or upstream coupling justifies a named capability.

Current public capabilities include listing, taxonomy-term loading, and site identity. `queries/_shared/` is private implementation for the query layer.

Do not create a query capability only to shorten one route.

## Styles

- `styles/tokens.css` defines shared design vocabulary used by reusable code.
- `styles/theme.css` is the default reference theme and an expected divergence surface.

Tokens are architectural only when they represent reusable design vocabulary. Current color choices, typography choices, or section styling in the reference theme are not client standards.

## Content Model

`seed/seed.json` is the canonical default Platform model and regression seed. It exists to exercise important CMS/runtime/presentation paths. It is not a universal client schema.

Client delivery may extend or reduce the model when requirements justify it, provided affected routes, generated types, URL/search/taxonomy/locale behavior, and presentation stay coherent.

## Runtime boundaries

`astro.config.mjs`, `src/live.config.ts`, `src/worker.ts`, Cloudflare bindings, and generated/runtime configuration follow upstream requirements. Do not relocate or wrap them for architectural symmetry.

Compatibility is established by the dependency manifest, canonical lockfile, generated types, verification gates, and runtime/Staging evidence rather than by hard-coded version prose in this document.
