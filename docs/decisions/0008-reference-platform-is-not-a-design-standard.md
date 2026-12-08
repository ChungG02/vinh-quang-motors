# ADR 0008 — Treat the default Platform as a capability test surface, not a design standard

## Status

Accepted.

## Context

The canonical application needs real pages, compositions, copy, CSS, and content so layout primitives, semantic components, EmDash features, and verification can be exercised end-to-end.

If coding agents treat those choices as normative templates, reference-site art direction can accidentally become a constraint on future client work. That would reduce design variability and encourage promotion of site-specific presentation into shared Platform code.

## Decision

Treat current default presentation as **reference implementation only**.

The following are non-normative unless another contract explicitly says otherwise:

- page/section order;
- visual hierarchy;
- copy and branding;
- color/typography choices in the default theme;
- which structure primitive is used for a particular reference-site section;
- archive/detail/homepage art direction;
- current composition file internals.

Reusable rules must be derived from technical responsibility, semantic component contracts, neutral structure algorithms, Content Model semantics, or evidence from multiple real implementations—not from one reference design.

## Consequences

- Client delivery is free to rewrite `site/compositions/`, site shell presentation, and `styles/theme.css` while preserving architecture/data contracts.
- Coding agents should inspect the current design to understand available capabilities, not to copy it automatically.
- Platform promotion requires evidence independent of the default design.
- Regression tests may still lock specific reference inventory/behavior where that inventory is intentionally used to test the canonical Platform.

## Revisit when

IntelCloud intentionally introduces a separate named design system/theme product with its own explicit visual contract. Such a product must not be inferred implicitly from this reference site.
