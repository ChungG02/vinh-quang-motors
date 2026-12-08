# ADR 0003 — Keep `structure/` as a small neutral layout grammar

## Status

Accepted.

## Context

The Platform must support varied editorial, catalog, marketing, and SME designs. A stable geometric vocabulary helps humans and coding agents compose designs without turning every repeated layout into a semantic component.

## Decision

Treat `structure/` as a deliberate exception to strict `Promote, not Predict`: maintain a small pre-designed grammar of common layout algorithms.

Add a primitive only when it owns a layout algorithm meaningfully different from the closest existing primitive.

Do not name structure primitives after content domains, client sections, or visual presets.

## Consequences

- Some primitives may exist before they have many callers.
- The grammar gives agents a reusable geometry vocabulary.
- One-off art direction remains composition/site CSS rather than expanding the grammar automatically.
- The way the reference site combines primitives is not part of the grammar contract.

## Revisit when

Two primitives can no longer be distinguished by algorithm, a primitive is repeatedly bypassed because its abstraction is wrong, or platform CSS capabilities make a primitive unnecessary.
