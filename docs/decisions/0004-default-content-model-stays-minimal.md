# ADR 0004 — Keep the default Content Model minimal and representative

## Status

Accepted.

## Context

The canonical Platform needs enough content shape to exercise routes, taxonomy, search, Blocks, media, and presentation. It must not become a super-schema that predicts every future client industry.

## Decision

Keep the default reference model centered on:

- Pages;
- Posts + Category;
- Products + Type;
- Tag shared across Posts and Products;
- a bounded set of Page Blocks that have real renderers.

Do not add client-specific product/service/business fields to the default model without reuse evidence.

Services remain Pages until real use cases require a distinct content identity/schema/archive/query lifecycle.

## Consequences

- Client Content Models may legitimately extend or reduce the default model.
- Canonical seed data remains understandable as a regression corpus.
- Platform components only assume fields that belong to the default Platform contract.
- The presence of Products/Posts in the reference Platform is not a requirement that every client must expose both domains.

## Revisit when

Multiple real clients share the same content identity/data shape and promotion measurably reduces repeated implementation/maintenance.
