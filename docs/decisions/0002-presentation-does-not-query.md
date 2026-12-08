# ADR 0002 — IntelCloud presentation does not own queries

## Status

Accepted.

## Context

Astro allows data loading in components, but EmDash reads often affect response cache dependencies, error semantics, request context, URL policy, and batching.

## Decision

Custom IntelCloud query/I/O ownership is limited to `pages/`, `layouts/`, and `queries/`.

`site/`, `components/`, and `structure/` receive prepared data through props.

Presentation may use public EmDash UI primitives where their presentation semantics are appropriate. If an upstream primitive internally performs data work, treat that as an upstream integration boundary rather than precedent for custom component queries.

## Alternatives considered

- Let any component query when convenient.
- Wrap every EmDash query in an IntelCloud service and let components call services.

## Consequences

- Request owners can reason about required vs optional data, batching, status, and available cache hints.
- Components can require more explicit props but become easier to reuse/test independently of request state.
- Runtime behavior hidden inside upstream UI primitives must be validated as upstream behavior when cache/freshness matters.

## Revisit when

Astro/EmDash exposes a different data-loading contract that makes response cache/error ownership explicit without coupling reusable presentation to request I/O.
