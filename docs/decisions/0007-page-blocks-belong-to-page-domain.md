# ADR 0007 — Keep Page Block renderers in the Page component domain

## Status

Accepted; amended to the flat Page-domain public API.

## Context

The default model uses Blocks for Page composition. Those block renderers share Page semantics and are also useful from site compositions.

## Decision

Use `components/page/PageBlocks.astro` as the integration renderer for an EmDash Page block array.

Keep current block renderers flat in `components/page/` and export them through `@components/page`.

Direct use of a block renderer is allowed when a real caller uses the same semantic contract. Exporting a block does not make it a foundation component or a separate domain.

Do not create `components/page/blocks/` or private underscore naming merely to hide block renderers from the current manifest policy.

## Consequences

- The Page domain has a broader but predictable public surface.
- Model and renderer evolution remain coupled: do not claim a block capability in the canonical model without a renderer.
- Reference-site placement/order of Blocks is not part of this decision.

## Revisit when

The Page domain grows enough that the flat API causes demonstrated cognitive/versioning cost, or a block's semantics become broadly reusable outside Page and justify promotion elsewhere.
