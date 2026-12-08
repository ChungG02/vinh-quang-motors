# Repository instructions

This repository is the canonical IntelCloud EmDash/Astro web platform. Treat it as an engineering workspace for humans and coding agents, not as a finished client theme.

## Instruction priority

When sources disagree, use this order:

1. Source code and observed runtime behavior.
2. Executable verification in `scripts/`, TypeScript/Astro checks, and build results.
3. `docs/contracts/`.
4. `docs/architecture/`.
5. Accepted ADRs in `docs/decisions/`.
6. Skills, examples, comments, and reference-site implementation details.

Do not preserve stale documentation over verified source behavior. If a change intentionally alters a contract, update the owning contract and executable rule in the same change.

## Read only what the task needs

- Folder ownership, dependency direction, aliases, or Public API: read `docs/architecture/current-architecture.md` and `docs/contracts/dependency-and-public-api.md`.
- Querying, cache, HTTP status, URL generation, locale, translations, or EmDash entry data: read `docs/contracts/data-flow.md`.
- Header, footer, exact-locale menus, language navigation, or footer widgets: read `docs/contracts/site-shell.md` and `src/site/README.md`.
- `seed/seed.json`, collections, fields, taxonomies, or Page Blocks: read `docs/contracts/content-model.md`.
- `structure/`: read `docs/contracts/structure-grammar.md` and `src/structure/README.md`.
- `components/`: read `src/components/README.md`.
- Shared query capability: read `src/queries/README.md`.
- Completion and gates: read `docs/contracts/verification.md`.
- Repeatable workflow: use the matching `skills/<name>/SKILL.md`.

Do not load every document before a small change.

## Architectural invariants

- `pages/` owns request lifecycle: route params/query state, route-local I/O, required/optional query decisions, 404/500 behavior, cache application, SEO preparation, public URL preparation, and final page composition.
- `layouts/` owns document-level and global shell orchestration.
- `queries/` owns promoted shared I/O knowledge. Keep one-off route queries in the route until reuse or coupling justifies promotion.
- `site/` owns expected site-specific policy and presentation. Current subdirectories are `config/`, `shell/`, and `compositions/`.
- `components/` owns reusable semantic presentation.
- `structure/` owns neutral geometry/topology only.
- `styles/tokens.css` owns shared design vocabulary. `styles/theme.css` is an expected divergence surface.
- Keep `astro.config.mjs`, `src/live.config.ts`, `src/worker.ts`, and other runtime-defined files where Astro/EmDash/Cloudflare require them.
- Do not recreate root `features/`, `orchestration/`, `utils/`, `sites/*`, or workspace topology without a new architectural decision backed by evidence.

## Shared locale-routing invariants

- The canonical Platform has one root route implementation. Non-default locale routes are injected from the route registry in `astro.config.mjs`; do not create physical `src/pages/en/`, `src/pages/zh/`, or equivalent locale trees for the current architecture.
- `Astro.currentLocale` is the request locale authority. Resolve it through `src/site/config/locale.ts`; do not infer locale independently from pathname in presentation code.
- `src/site/config/url-policy.ts` owns public route literals and URL generation. Components, compositions, locale navigation, search results, and shell code must not duplicate public content/taxonomy paths.
- Public content is strict-locale. A locale route must not silently render an entry from another locale when EmDash reports fallback data.
- Structural language navigation may reuse route identity; content-detail language navigation must resolve real published translation siblings and their real slugs.
- Platform-owned UI copy belongs in `src/site/config/messages.ts`. CMS content, taxonomy labels, menu labels, and site-specific marketing copy do not.

## Dependency and API rules

- Import shared surfaces through `@structure`, `@components/<domain>`, `@queries/<capability>`, `@layouts/*`, or `@site/*`.
- Do not deep-import another component domain or query capability.
- `index.ts` files for structure, component domains, and public query capabilities are re-export manifests only.
- `queries/_shared/` is private to the query layer.
- `structure/` imports no EmDash code and no other `src/` layer.
- `site/` does not import `queries/`, `layouts/`, or `pages/`.
- `queries/` does not import presentation layers.
- Application component domains do not import other application component domains. They may use foundation domains and `@structure`.
- Current foundation component domains are `content` and `media`.

## Data-flow rules

- IntelCloud presentation code (`site/`, `components/`, `structure/`) does not call custom EmDash query APIs directly. Data arrives through props.
- `Base.astro` may own global shell I/O because `layouts/` is a document/global data owner. It applies available cache hints before passing presentation-ready data into `site/shell/`.
- Preserve EmDash entry shape when useful. Do not create a parallel domain entity merely to hide EmDash types.
- Preserve `entry.edit` metadata to the rendered field that supports inline editing.
- Apply every available `cacheHint` at the request/document orchestration boundary that owns the response.
- Required query failure is an HTTP/server error. Missing required content is 404. An explicitly optional enhancement may log and degrade only when the caller marks that behavior as optional.

## Shell and navigation rules

- `primary` and `footer` public menus are exact-locale. EmDash may support menu fallback internally, but the public IntelCloud shell must not render a fallback-language menu as if it belonged to the request locale.
- Prefer EmDash entity references for Page/Post/Taxonomy/Collection menu destinations. Use `custom` links only when the destination genuinely has no suitable identity/reference.
- Footer widgets are site-wide upstream data, not translation groups. The strict multilingual footer currently renders default-locale content widgets and exact-locale menu widgets; unsupported component widgets stay omitted until they have a locale-aware rendering contract.
- Do not use global Site Settings tagline as localized footer marketing copy. Site-specific multilingual copy needs a translation-capable owner.
- `SiteHeader.astro`, `SiteFooter.astro`, and `LocalizedWidgetArea.astro` receive prepared data; they do not add custom query ownership.

## Reference Platform is not a design standard

The current default site exists to exercise Content Model paths, structure primitives, semantic components, EmDash integration, locale behavior, and verification.

Do not infer a client design rule from:

- current copy, branding, colors, typography, or visual hierarchy;
- current section order or page composition;
- current use of a particular primitive/component in a reference composition;
- current archive/detail layouts;
- current header/footer arrangement.

A client implementation may replace site compositions, shell presentation, and theme while preserving architectural contracts. Promote presentation into Platform only when reuse is proven independently of the reference design.

## Content Model

- `seed/seed.json` is the canonical default Platform model and regression seed, not a mandatory schema for every client.
- The current reference model exercises Pages, Posts + Category, Products + Type, shared Tags, and Page Blocks.
- Client models may extend or reduce that model when the client use case requires it; update all affected routes, search, URL policy, generated types, and presentation together.
- The homepage Page entry is optional in the current reference implementation. Absence of a seeded homepage entry is not itself an error.
- Do not edit generated EmDash types manually.

## Change discipline

- Prefer `Promote, not Predict`.
- Do not create an abstraction merely to make a route shorter or a tree more symmetrical.
- Use EmDash directly where its public API/UI primitive already fits the responsibility. Do not add 1:1 wrappers.
- Keep site-specific presentation in the smallest meaningful owner under `site/`; do not create a generic `site/extensions/` bucket.
- `structure/` is the intentional exception: it is a small pre-designed geometry grammar. Add a primitive only when it owns a distinct layout algorithm.
- Do not change the EmDash/Astro/Cloudflare compatibility set as incidental work. Treat upstream upgrades as a dedicated task.
- Do not add a new locale until locale metadata, Platform messages, route/URL behavior, CMS translation data, and verification expectations have an explicit owner.

## Verification

Use the smallest useful check while iterating, but do not substitute a fast/advisory command for the release gate. The verification model is owned by `docs/contracts/verification.md`.

During active coding, prefer:

```powershell
pnpm verify:changed
```

Run focused source/build gates when the affected surface requires them:

```powershell
pnpm seed:validate
pnpm verify:architecture:strict
pnpm verify:inventory
pnpm verify:structure
pnpm typecheck
pnpm build
```

When the local app is running and request behavior matters:

```powershell
pnpm verify:smoke
```

When locale routing, translated content URLs, canonical/hreflang, localized Search, RSS, or language navigation changes:

```powershell
node scripts/verify-i18n-runtime.mjs
```

When header/footer/menu/widget locale behavior changes:

```powershell
node scripts/verify-shell-locale.mjs
```

On Staging, require the published translation graph when that data is expected:

```powershell
node scripts/verify-i18n-runtime.mjs `
  --base-url <staging-url> `
  --require-translations
```

Require exact `primary` and `footer` menus only after every enabled release locale has those menu rows:

```powershell
node scripts/verify-shell-locale.mjs `
  --base-url <staging-url> `
  --require-menus
```

Admin, LiveView, Preview, editor mutations, and publish/cache invalidation remain targeted Staging checks; do not pretend deterministic HTTP smoke proves those stateful/authenticated flows.

Diagnostics that inform review but do not block release:

```powershell
pnpm verify:advisories
pnpm analyze:unused
```

`pnpm verify:platform:strict` is the canonical Platform source/build gate. It runs verifier self-tests, Platform inventory, multilingual route-topology checks, structure contracts, AST-based architecture checks in strict-import mode, seed validation, typecheck, and build. Runtime smoke remains separate because it requires a running application.

When changing verifier behavior itself, run `pnpm verify:self-test` and preserve stable rule IDs. Do not weaken a rule only to make an implementation pass; change the owning contract and executable rule together when the invariant genuinely changes.

## Definition of done

A task is complete when:

- changed code has the correct owner and dependency direction;
- Public API/import rules are preserved;
- required status, cache, edit metadata, URL, and locale behavior are preserved;
- exact-locale shell/navigation behavior is preserved when the shell is affected;
- reference-site presentation has not been promoted into a general rule without evidence;
- relevant automated checks pass and the result is reported accurately;
- Staging evidence is collected when the behavior depends on Cloudflare, real translations, Admin/editor state, or upstream cache behavior;
- changed architectural decisions/contracts are updated at their owning files rather than duplicated elsewhere.
