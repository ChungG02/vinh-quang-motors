# ADR 0006 — `site/` is the expected-divergence presentation/policy surface

## Status

Accepted; amended to the current `config/`, `shell/`, `compositions/` topology.

## Context

Client websites must vary in branding, shell, URL policy, and page-level art direction while sharing technical Platform invariants. A generic directory for "all client code" would blur technical ownership.

## Decision

Use `site/` for site-specific policy and presentation whose technical responsibility is genuinely site-level.

Current owners:

- `site/config/`: URL and locale policy;
- `site/shell/`: site header/footer and their local props contract;
- `site/compositions/`: page-level presentation separated from route lifecycle.

Do not create generic buckets such as `site/extensions/`, `site/views/`, or `site/sections/` by default.

Client-specific technical concerns remain in their technical owners. A client-only route remains in `pages/`; a promoted/shared query belongs in `queries/`; reusable semantics belong in `components/` when promotion is justified.

## Consequences

- `site/` and `styles/theme.css` are expected to diverge across client implementations.
- Path alone does not prove whether a file originated in Platform or client work.
- Client composition can change dramatically without forcing shared query/runtime code to change.
- Current reference compositions are replaceable implementation, not design standards.

## Revisit when

The distribution model changes enough that provenance/ownership is no longer copy-per-client, or real client work repeatedly exposes a missing site-level responsibility that deserves a named owner.
