# ADR 0005 — Use EmDash directly at appropriate boundaries

## Status

Accepted.

## Context

EmDash already provides query APIs, types, UI primitives, SEO helpers, menu/widget/comment capabilities, Blocks, plugins, and runtime integration.

## Decision

Use public EmDash APIs/types/UI primitives directly when they fit the caller's responsibility.

Create an IntelCloud helper/wrapper only when it does at least one meaningful job:

- centralizes repeated knowledge;
- isolates a real unstable/upstream-specific detail;
- creates a semantic contract shared by multiple callers.

Do not create 1:1 wrappers merely to rename EmDash APIs.

## Consequences

- EmDash remains visible at appropriate integration boundaries.
- Upstream upgrades require explicit search/testing of those boundaries.
- `queries/` stays focused on promoted I/O knowledge rather than becoming a mandatory service facade.

## Revisit when

A public upstream surface repeatedly breaks and a focused adapter demonstrably lowers upgrade cost across real callers.
