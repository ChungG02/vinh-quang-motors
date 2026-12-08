# ADR 0001 — Organize source by technical responsibility

## Status

Accepted.

## Context

A small EmDash starter can keep querying, response handling, markup, and site presentation close together. IntelCloud needs a codebase that humans and coding agents can change consistently across many derived sites without introducing a service layer for every upstream API.

## Decision

Organize `src/` by technical responsibility:

- `pages/`: request lifecycle and route orchestration;
- `layouts/`: document/global shell orchestration;
- `queries/`: promoted shared I/O knowledge;
- `site/`: expected site-specific policy/presentation;
- `components/`: reusable semantic presentation;
- `structure/`: neutral geometry/topology;
- `styles/`: shared tokens and theme.

Do not use root `features/`, `orchestration/`, or `utils/` as default architectural layers.

Keep framework/runtime-defined files in the locations required by Astro, EmDash, and Cloudflare.

## Alternatives considered

- Feature-first root topology for all source.
- Mandatory service/orchestration wrappers around every EmDash API.
- Keep the upstream Blog starter topology unchanged.

## Consequences

- Ownership is more explicit than in the starter template.
- Some site-specific technical files may still live outside `site/`; path is responsibility, not provenance.
- Dependency direction can be machine-checked.
- Public APIs are domain/capability scoped rather than exposed through one central barrel.

## Revisit when

Repeated real changes cannot find a stable owner, or another topology demonstrably reduces cognitive/upgrade cost without creating wrapper layers that add no semantic value.
