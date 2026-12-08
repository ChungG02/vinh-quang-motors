# ADR 0009 — Shared locale routing and strict public locale behavior

- Status: Accepted
- Date: 2026-10-07

## Context

The Platform needs to support single-language and multilingual client sites without maintaining separate source branches or duplicated Astro route trees.

Initial multilingual proof used physical `src/pages/en/` and `src/pages/zh/` copies. That proved EmDash content/taxonomy locale behavior but duplicated route implementations and created an obvious drift/upgrade cost.

Astro provides a public route-injection integration API, while EmDash expects Astro to own public locale routing and exposes locale-aware content/menu/taxonomy APIs. Staging proof showed that injected `/en/...` and `/zh/...` routes can preserve `Astro.currentLocale`, translated slugs, LiveView/Preview, canonical, and `hreflang` while using the same root route implementation.

EmDash also supports fallback behavior in some locale lookups. For public IntelCloud URLs, silently rendering another locale under the requested-locale URL hides missing translations and can mix navigation/content languages.

## Decision

Use one shared root route implementation for all enabled locales.

`astro.config.mjs` owns an explicit public locale-route registry. Non-default locale routes are injected from that registry and point to the same root route entrypoints. Physical per-locale route trees are not part of the canonical Platform topology.

Treat `Astro.currentLocale` as the request locale authority. Pass the resolved locale through queries, URL generation, Platform messages, shell preparation, Search, RSS, and SEO/document integration.

Apply strict public locale behavior:

- content detail does not render another locale as fallback under the requested-locale URL;
- shell `primary`/`footer` menus render only when an exact locale row exists;
- content language navigation uses real published translation siblings/slugs;
- Platform-owned UI copy must have an explicit message value for every supported Platform locale;
- site-specific content without translation identity is not runtime-auto-translated.

## Consequences

### Positive

- Single-language and multilingual sites use the same source architecture.
- Route fixes and upstream upgrades are made once instead of being copied across locale trees.
- Missing translations become explicit rather than being hidden by public fallback.
- URL/locale behavior has clear owners and can be machine-checked.
- Client delivery can enable/disable locales through configuration and CMS data instead of source branching.

### Costs

- A released multilingual site must provision translation data for content/taxonomy/menu surfaces it promises to users.
- Exact shell menus require one menu row per enabled release locale.
- Widget content that has no translation identity cannot be localized automatically; the strict footer must omit or constrain unsupported widget types.
- Verifiers currently encode the canonical `vi/en/zh` baseline in some defaults and must be updated when the canonical locale set changes.

## Rejected alternatives

### Separate single-language and multilingual branches

Rejected because bug fixes, route changes, verifier changes, and EmDash upgrades would drift across branches.

### Physical `src/pages/<locale>/` copies

Accepted only as a temporary proof technique. Rejected as the canonical topology because it duplicates request code and increases upgrade cost.

### Custom middleware/manual locale router

Not selected because it would take ownership away from Astro i18n and risk changing `Astro.currentLocale`/upstream assumptions. Public Astro route injection achieved the required topology with a smaller compatibility surface.

### Public fallback to the default locale

Rejected as the default IntelCloud behavior because it makes missing translation coverage invisible and can present mixed-language public surfaces.

## Revisit conditions

Revisit this decision if:

- Astro removes/changes the public route-injection capability in a way that cannot preserve current locale semantics;
- EmDash introduces a materially different official routing/translation contract;
- a required locale needs a URL topology that cannot be represented by the shared route registry;
- client delivery demonstrates that strict public fallback causes a business requirement that cannot be handled through explicit translation coverage or a narrowly scoped policy.
