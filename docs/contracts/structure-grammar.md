# Structure grammar contract

## Purpose

`structure/` is the neutral layout grammar of the Platform. It describes geometry, topology, and spatial behavior without knowing whether content is a Post, Product, Page, taxonomy, or client-specific domain.

Structure primitives are reusable architectural vocabulary. The default site's current combinations of those primitives are only examples.

## Invariants

A structure primitive:

- does not query;
- does not import EmDash;
- does not import other `src/` layers;
- does not own business/content semantics;
- does not own branding/copy;
- does not become a wrapper for a named reference-site section;
- is public only through `@structure`.

A new primitive is justified by a distinct **layout algorithm**, not by a new content name, visual preset, or one-off composition.

## Selection model

Choose by spatial relationship:

| Question | Primitive |
| --- | --- |
| Bound width/gutters | `Container` |
| Vertical region spacing | `Section` |
| Let one child escape a narrower flow | `Breakout` |
| Vertical sibling flow | `Stack` |
| Horizontal wrapping flow | `Cluster` |
| One continuous flow fragmented into columns | `Columns` |
| Uniform independent items | `Grid` |
| Exactly two peer regions by ratio | `Split` |
| Flexible main region + bounded side region | `Rail` |
| Author-directed asymmetric track occupancy | `Mosaic` + `MosaicItem` |
| Independent variable-height items packed automatically | `Masonry` |
| Multiple children sharing one frame/layering | `Overlay` |
| Sticky spatial behavior | `Sticky` |
| One-row horizontal overflow | `Scroller` |

## Boundary rules

- Use `Rail`, not an extreme `Split` ratio, when one side is intrinsically bounded.
- Use `Grid` for uniform placement, `Masonry` for automatic variable-height packing, and `Mosaic` for author-directed occupancy.
- Use `Columns` only for a continuous reading/content flow, not independent cards.
- Use `Breakout` only to widen a child within flow; it is not an overlap/free-positioning primitive.
- Use `Overlay` for same-frame layering, not as a general coordinate system.
- Use `Scroller` when items must stay on one line; do not add a no-wrap mode to `Cluster`.
- `Sticky` modifies behavior and usually lives inside another topology; it does not create content semantics.

## Composition vs primitive

A repeated-looking section is not automatically a new primitive. Compose existing primitives first.

Examples such as "hero", "article + TOC", "listing + filters", or "featured product grid" are composition recipes, not structure API names.

Site-specific CSS is allowed when art direction requires geometry that is too specific or insufficiently repeated to justify a Platform primitive.

## API reference

`src/structure/README.md` documents the current public props and responsive behavior of each primitive. `src/structure/index.ts` is the actual export manifest.
