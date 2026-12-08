---
name: add-or-promote-capability
description: Add a reusable query/component capability or promote proven implementation into shared platform-web-emdash code while preserving ownership and avoiding premature abstraction. Use when introducing a component domain, public query capability, structure primitive candidate, or moving site/client implementation into canonical Platform reuse.
---

# Workflow

## Establish evidence

Identify the real callers/use cases. Ask:

- What repeated knowledge or semantic contract is being centralized?
- Is there a second real consumer, or another strong reason such as unstable upstream coupling/security foundation?
- Is the candidate reusable independent of the current reference-site art direction?

If the answer is only "the default site uses it", keep it in the current site owner.

## Choose the owner

- Shared I/O knowledge → `queries/<capability>/`.
- Reusable semantic presentation → `components/<domain>/`.
- Site-specific policy/presentation → the smallest meaningful owner under `site/`; use existing `config/`, `shell/`, or `compositions/` when they fit.
- Neutral geometry with a distinct layout algorithm → consider `structure/`.

Do not create `site/extensions/` as a generic bucket.

## Implement a component capability

- Keep IntelCloud query logic out of presentation.
- Create/update the domain `index.ts` manifest.
- Avoid application-domain-to-application-domain imports.
- Colocate pure helper/adapter with its semantic owner.
- Preserve EmDash edit/type/media contracts needed by the component.

## Implement a query capability

- Create `queries/<capability>/index.ts` as a re-export manifest.
- Keep implementation in sibling files.
- Keep presentation/site dependencies out.
- Use `@queries/<other>` for cross-capability dependencies.
- Avoid cycles.
- Keep query-private helpers in `queries/_shared/` only when more than one query capability needs them.

## Promote from site/client code

Remove:

- client names/branding;
- design-specific copy or layout assumptions;
- client-only schema assumptions;
- URL/locale rules that belong to site policy.

Do not promote a visual pattern merely because it appears in the canonical reference implementation.

## Verification

```powershell
pnpm verify:architecture:strict
pnpm typecheck
pnpm build
```

Run `pnpm verify:foundation` when changing canonical Platform presentation inventory/structure grammar.

## Report

State the evidence for promotion, the new public contract, remaining site-specific behavior, and verification results.
