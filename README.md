# IntelCloud EmDash Web Platform

`platform-web-emdash` is the canonical IntelCloud web platform built on EmDash, Astro, and Cloudflare. It is a complete runnable application and a reference implementation used to develop, verify, and evolve reusable web-platform capabilities.

The repository is not a universal visual theme. Its default website is a test surface for Content Model behavior, EmDash integration, locale behavior, layout primitives, semantic components, and delivery/upgrade experiments. Client websites are expected to vary in branding, shell presentation, composition, and content model where their requirements justify it.

## Repository map

```text
platform-web-emdash/
├── AGENTS.md                  # Operational instructions for coding agents
├── docs/
│   ├── architecture/          # Current system shape and knowledge model
│   ├── contracts/             # Enforceable interaction/invariant rules
│   └── decisions/             # Accepted technical decisions and trade-offs
├── skills/                    # Repo-local repeatable engineering workflows
├── scripts/                   # Executable architecture/runtime regression checks
├── seed/seed.json             # Canonical default Content Model/regression seed
└── src/
    ├── pages/                 # One shared request/route implementation
    ├── layouts/               # Document/global shell orchestration
    ├── queries/               # Promoted shared I/O knowledge
    ├── site/                  # Site policy, locale policy, shell, compositions
    ├── components/            # Reusable semantic presentation
    ├── structure/             # Neutral layout grammar
    ├── styles/                # Shared tokens + default theme
    ├── live.config.ts         # EmDash runtime integration
    └── worker.ts              # Cloudflare Worker entry point
```

Start with [`AGENTS.md`](AGENTS.md) when using a coding agent. The repository knowledge model is documented in [`docs/architecture/repository-knowledge-model.md`](docs/architecture/repository-knowledge-model.md).

## Architectural model

The core separation is responsibility-based:

- request and data ownership stay in routes/layouts/queries;
- site-specific policy and presentation live under `site/`;
- reusable semantic UI lives under `components/`;
- neutral geometry lives under `structure/`;
- machine-checkable boundaries are enforced by verifier scripts.

The current reference site may demonstrate one composition of these capabilities. That composition is not a template that client work must copy.

## Locale model

The canonical Platform uses one shared root route implementation for all enabled locales. `astro.config.mjs` defines the site locale set and injects non-default public routes from the shared route registry; physical `src/pages/en/` or `src/pages/zh/` route trees are not part of the architecture.

Request-aware code resolves locale from `Astro.currentLocale`. Public URL generation is owned by `src/site/config/url-policy.ts`; Platform-owned UI copy is owned by `src/site/config/messages.ts`; content-detail language navigation resolves real published translation siblings rather than reusing the current slug.

Public locale behavior is intentionally strict: content or shell navigation from another locale must not be rendered as if it belonged to the requested locale. Exact `primary`/`footer` menu translations and site-specific CMS content are delivery data, not hard-coded Platform copy.

See [`docs/contracts/data-flow.md`](docs/contracts/data-flow.md) and [`docs/contracts/site-shell.md`](docs/contracts/site-shell.md) for the live contracts.

## Local development

Use the package manager pinned in `package.json`.

```powershell
pnpm install
pnpm dev
```

EmDash Admin is available under `/_emdash/admin` in the local application.

The current site's media storage uses the Cloudflare R2 `MEDIA` binding configured in `astro.config.mjs`. The root `uploads/` directory is the EmDash CLI's default output for downloaded seed/import media; it is generated local data and is excluded from Git. It is not the website's media storage. Keep local R2 state under `.wrangler/` and migration/restore media separate from this CLI output.

See [workspace hygiene](docs/workspace-hygiene.md) for generated files, local runtime data, browser tooling, and restoration of historical migration inputs.

## Verification

Fast feedback while editing:

```powershell
pnpm verify:changed
```

Focused source/build checks:

```powershell
pnpm verify:architecture:strict
pnpm verify:inventory
pnpm verify:structure
pnpm seed:validate
pnpm typecheck
pnpm build
```

Canonical Platform source/build gate:

```powershell
pnpm verify:platform:strict
```

The strict gate runs verifier self-tests, Platform inventory, multilingual route-topology checks, structure contracts, AST-based architecture verification, seed validation, typecheck, and build.

Runtime checks require a running target and are intentionally separate:

```powershell
pnpm verify:smoke
node scripts/verify-i18n-runtime.mjs
node scripts/verify-shell-locale.mjs
```

For Staging translation evidence:

```powershell
node scripts/verify-i18n-runtime.mjs `
  --base-url https://platform-web-emdash.intelcloud.workers.dev `
  --require-translations
```

Once every enabled release locale has exact `primary` and `footer` menu rows:

```powershell
node scripts/verify-shell-locale.mjs `
  --base-url https://platform-web-emdash.intelcloud.workers.dev `
  --require-menus
```

Non-blocking review aids:

```powershell
pnpm verify:advisories
pnpm analyze:unused
```

See [`docs/contracts/verification.md`](docs/contracts/verification.md) for rule ownership, runtime/Staging boundaries, and the distinction between deterministic gates and stateful integration checks.

## Working with the repository

- Do not introduce a new layer because a single task would look cleaner with one.
- Do not turn reference-site art direction into Platform semantics.
- Do not duplicate locale route implementations by creating per-locale `src/pages/` trees.
- Do not bypass `url-policy.ts` for public content/taxonomy URLs.
- Do not treat upstream locale fallback as acceptable public behavior when the Platform contract requires an exact locale.
- Do not change the default Content Model merely to satisfy one client design.
- Promote shared query/presentation capability only after reuse/coupling is demonstrated.
- Update contracts and executable checks together when an invariant changes.

## Runtime

The application runs on Astro with the Cloudflare adapter and EmDash Cloudflare runtime. D1, R2, Worker bindings, plugins, and deployment behavior are runtime concerns; version compatibility is determined by `package.json`, the canonical lockfile, generated types, executable verification, and Staging evidence rather than by version prose in this README.
