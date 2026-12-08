---
name: architecture-review
description: Review or design a change that affects source ownership, dependency direction, Public API, aliases, module boundaries, new folders/domains, or verifier architecture rules in platform-web-emdash. Use for placement questions, proposed architectural layers, dependency violations, or changes that may alter an accepted boundary.
---

# Workflow

## Load context

Read:

- `docs/architecture/current-architecture.md`
- `docs/contracts/dependency-and-public-api.md`

Read the relevant ADR only when the task may reverse or amend an accepted decision.

Inspect the actual callers/imports and `scripts/platform-architecture.config.mjs` before proposing a change.

## Classify the responsibility

For each file/capability, answer:

1. Does it own request-specific I/O/status/cache/SEO? → `pages/`.
2. Does it own document/global shell orchestration? → `layouts/`.
3. Does it own promoted shared I/O knowledge? → `queries/`.
4. Is it site-specific policy or page-level presentation? → a narrowly named owner under `site/`.
5. Is it reusable semantic presentation? → `components/<domain>/`.
6. Is it neutral geometry/topology only? → consider `structure/`.

Do not create a root layer merely to make routes smaller or the tree more symmetrical.

## Check the proposal

Verify:

- allowed dependency direction;
- Public API/manifest implications;
- whether an existing owner can handle the change;
- whether reference-site design is being mistaken for a Platform rule;
- whether the proposed abstraction has real reuse/coupling evidence;
- whether the verifier can/should enforce the rule deterministically.

## If changing architecture

Update the owning contract first. Amend/add an ADR when the trade-off or boundary changes materially. Then update verifier configuration/logic if the rule is machine-checkable.

## Verification

Run at minimum:

```powershell
pnpm verify:architecture:strict
pnpm typecheck
```

Run domain-specific/build/runtime checks when source behavior changes.

## Report

Return:

- proposed/current owner;
- allowed dependencies and Public API;
- evidence for or against a new abstraction;
- affected contract/ADR/verifier;
- checks executed and any unresolved runtime evidence.
