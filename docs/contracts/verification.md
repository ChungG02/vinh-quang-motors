# Verification contract

## Principle

Automate a rule only at a layer that can prove it reliably without excessive maintenance. Use types for type/exhaustiveness guarantees, AST/import analysis for dependency boundaries, filesystem checks for inventory/topology, small lexical checks for lexical ownership rules, runtime smoke for HTTP behavior, and Staging/manual review for stateful or semantic behavior.

Do not turn reference-site design choices into Platform invariants. Do not turn a mutable editorial workflow into a deterministic release gate when timing, authentication, cache state, or data preparation is part of the behavior being tested.

## Rule IDs and reporting

Blocking verifier issues use stable rule IDs. Human-readable diagnostics and JSON output are both supported so developers and coding agents can reason about the same failure identity.

When an invariant genuinely changes, update the owning contract and executable rule together. Do not change a rule ID merely because implementation details changed.

## Architecture verification

```powershell
pnpm verify:architecture:strict
```

Architecture verification uses Astro-aware parsing and TypeScript AST import analysis. It checks responsibility/dependency direction, public API/deep-import boundaries, query-layer cycles/private surfaces, URL/source ownership rules, and retired architectural paths selected by current policy.

Strict-import mode is required for canonical Platform merge/release evidence.

## Platform inventory

```powershell
pnpm verify:inventory
```

Inventory checks protect the canonical reference Platform's expected files/capability surface. They are not universal requirements for every client snapshot.

Do not restore an unused Platform file into a client merely to satisfy a Platform-only inventory expectation. A future client verification surface should preserve reusable invariants without requiring exact canonical inventory.

## Structure contracts

```powershell
pnpm verify:structure
```

Structure verification checks selected public/default contracts of the neutral layout grammar, such as defaults and attribute forwarding. It must not lock private helper names or harmless implementation detail.

## Verifier self-test

```powershell
pnpm verify:self-test
```

Self-test mutates isolated fixtures and requires the verifier to fail with the expected stable rule ID. It also checks deterministic exception behavior and verifies that implementation-only changes do not fail a contract gate.

Run self-test whenever verifier policy, engine, or fixtures change. The canonical strict Platform command also runs self-test.

## Temporary architecture exceptions

Temporary exceptions live in `scripts/platform-architecture.config.mjs`. An exception must identify the rule, explain the reason, and may be bounded by repository/package release version.

Do not use wall-clock expiry for a blocking gate: the same revision/toolchain should not change from PASS to FAIL merely because the date changed.

Exceptions are visible in verifier reporting. Keep the list small and remove exceptions when the compatibility bridge is gone.

## Seed validation

```powershell
pnpm seed:validate
```

This proves that the canonical seed is valid for the installed EmDash compatibility set. It does not prove public runtime behavior, editor UX, locale coverage, cache behavior, or client suitability.

## Typecheck and build

```powershell
pnpm typecheck
pnpm build
```

These prove TypeScript/Astro/build compatibility for the checked source and installed dependency tree. Typecheck is the preferred proof for contracts already represented by generated/mapped types; do not duplicate those guarantees with fragile source-string markers.

A successful build is not a runtime correctness claim.

Collection sitemap checks must follow every matching child sitemap advertised by `/sitemap.xml`. EmDash paginates large collections; absence from the first child sitemap alone does not prove a published entry is missing. Verify expected public URLs and reject compatibility URLs across all advertised pages, checking each response's status and XML shape.

## Runtime smoke

Start the local application first:

```powershell
pnpm dev
```

Then run:

```powershell
pnpm verify:smoke
```

The canonical smoke runner validates the default seed fixtures before making requests. Cases cover stable request behavior such as published content, hidden drafts, 404 behavior, archives/taxonomies, search visibility, and RSS behavior. They intentionally avoid locking reference layout/CSS.

Override the target when needed:

```powershell
node scripts/verify-runtime-smoke.mjs --base-url http://localhost:4322
node scripts/verify-runtime-smoke.mjs --case draft-post-hidden
```

`INTELCLOUD_SMOKE_BASE_URL` may also provide the base URL.

Use separate Staging evidence for Cloudflare-specific behavior such as real bindings, cache freshness/invalidation, authenticated Admin/inline-edit flows, plugin behavior, and other properties that local HTTP smoke cannot prove.

## Multilingual topology

The canonical Platform uses one shared root route implementation. Non-default locale routes are generated from that implementation; physical `src/pages/en/` and `src/pages/zh/` route trees must stay absent for the current `vi/en/zh` baseline.

```powershell
node scripts/verify-i18n-topology.mjs
```

The topology check is part of `verify:platform:strict`.

The current topology verifier intentionally encodes the canonical `vi/en/zh` baseline. If the Platform adopts another canonical locale, update/refactor this verifier together with locale config/messages rather than creating a new physical route tree.

## Multilingual runtime

When locale behavior changes, run:

```powershell
node scripts/verify-i18n-runtime.mjs
```

By default it targets `http://localhost:4321` and checks the current Platform locale set for:

- shared structural routes;
- `<html lang>`;
- language-switcher route identity;
- Search query preservation;
- localized RSS language.

Requests do not carry browser cookies and send `Cache-Control: no-cache`/`Pragma: no-cache`, making the check less dependent on browser session state than manual LiveView testing.

The verifier also inspects the canonical published Post used by the default smoke seed. When that Post exposes a complete published translation set, it follows the `hreflang` graph and checks real sibling URLs, self-canonical behavior, reciprocal `hreflang`, and content language-switcher destinations.

If the local database does not contain those translations, the translation-graph portion is skipped instead of making local verification depend on Staging data.

For Staging, require the full published translation graph explicitly:

```powershell
node scripts/verify-i18n-runtime.mjs `
  --base-url https://platform-web-emdash.intelcloud.workers.dev `
  --require-translations
```

Use `--content-path` only if the canonical translated regression Post changes. Runtime options also allow locale/default-locale overrides for targeted experiments.

Do not add draft/publication/cache-transition assertions to this deterministic smoke gate: those depend on mutable editorial state and belong in targeted Staging integration checks.

## Shell locale verification

When Header/Footer/menu/widget locale behavior changes, run:

```powershell
node scripts/verify-shell-locale.mjs
```

The shell verifier requests the selected structural path in each configured test locale, reads the rendered exact/missing menu state, and crawls internal Header/Footer links. Shell internal links returning `4xx` fail the check.

The default mode allows a locale menu to be `missing` because a development/Staging dataset may not yet have exact translations for `primary`/`footer`.

When every enabled release locale is required to have exact shell menus, promote data completeness into the check explicitly:

```powershell
node scripts/verify-shell-locale.mjs `
  --base-url https://platform-web-emdash.intelcloud.workers.dev `
  --require-menus
```

This distinction is intentional: source architecture can be correct while translation data is incomplete. Once a release contract requires the menu data, `--require-menus` turns that missing data into a delivery failure.

The shell verifier does not prove visual quality, dropdown interaction, authenticated editing, or cache invalidation after menu/widget mutations.

## Stateful Staging integration checks

The following behavior is intentionally not part of deterministic HTTP/source gates:

- Admin authentication and editor flows;
- LiveView/Preview behavior that depends on authenticated/editor state;
- draft → publish transitions;
- cache invalidation immediately after content/menu/widget mutation;
- visual/art-direction quality;
- browser-cookie/session-specific behavior.

Run targeted Staging checks when a change affects these capabilities. Record the exact deployed revision when the evidence is release-critical.

## Advisory diagnostics

```powershell
pnpm verify:advisories
pnpm analyze:unused
```

Advisories are review signals, not blocking invariants. Current examples include suspicious `loadListing()` calls without an explicit `limit` and unusually large routes that may deserve a reuse review.

`analyze:unused` uses Knip as an informational dead-file/export/dependency analysis surface. Treat findings as candidates for review; do not delete code merely to make Knip quiet.

Warnings must not be promoted to blocking errors until false-positive/false-negative behavior is understood and an owning contract exists.

## Changed-file fast check

```powershell
pnpm verify:changed
```

This command uses Git changed/untracked paths to select useful local checks. When architecture-relevant files changed, it still checks the full architecture graph so cycles and cross-file violations are not hidden by a partial scan.

The command is a **FAST CHECK — not a release gate**. Always run `verify:platform:strict` before merge/release.

## Aggregate Platform gates

```powershell
pnpm verify:platform:quick
pnpm verify:platform:strict
```

The canonical strict Platform command currently runs, in order:

1. verifier self-test;
2. Platform inventory;
3. multilingual route-topology contract;
4. structure contracts;
5. architecture verification using AST imports + strict import rules;
6. seed validation;
7. typecheck;
8. build.

`verify:platform:quick` skips build and is for iteration, not release evidence.

Runtime smoke, multilingual runtime, shell locale checks, Staging integration, and advisory tooling are intentionally not inside the aggregate source/build gate because they require a running target, mutable CMS data, or review context.

## Recommended evidence by change type

| Change | Minimum evidence |
| --- | --- |
| Pure presentation/CSS | `verify:changed`, typecheck; strict gate before merge |
| Dependency/import/source ownership | architecture focused gate + strict gate |
| Content Model/seed | seed validation + typecheck/build + relevant runtime smoke |
| Route/query/status behavior | strict gate + runtime smoke |
| Locale route/URL/message/Search/RSS | strict gate + i18n runtime |
| Header/Footer/menu/widget locale | strict gate + shell locale verifier; i18n runtime when navigation/SEO changes |
| EmDash/Astro/Cloudflare upgrade | upgrade workflow + all affected focused/runtime/Staging checks |
| Admin/Preview/cache mutation | deterministic gates + targeted Staging evidence |

## Client verification status

There is currently no canonical `verify:client` command in this repository.

Do not infer from that absence that a client site must preserve the Platform's exact inventory. A future client gate should preserve applicable architecture/data/runtime/locale invariants while allowing intentional client Content Model and presentation divergence.

Until such a gate exists, document which Platform-only inventory checks do not apply to a materially customized client snapshot.

## Changing verification policy

Do not edit a verifier only to silence a failing implementation.

When a verification rule is no longer correct:

1. identify the owning contract/decision;
2. decide whether the invariant changed or the verifier was wrong;
3. update the contract and executable enforcement together;
4. preserve/add a stable rule ID;
5. update/add a self-test fixture for high-risk engine/rule behavior when appropriate;
6. run `pnpm verify:self-test` and the affected focused gate;
7. finish with `pnpm verify:platform:strict`;
8. add runtime/Staging evidence if the changed rule protects runtime behavior.
