# Repository documentation

`docs/` contains durable technical knowledge required to understand, change, and verify this codebase. It is not the project-wide strategy or historical discussion archive.

## Ownership

| Directory | Owns | Does not own |
| --- | --- | --- |
| `architecture/` | Current structural model and knowledge organization | Step-by-step task workflows, historical debate |
| `contracts/` | Rules that code/modules must preserve | Rationale history, visual design examples |
| `decisions/` | Accepted decisions, trade-offs, revisit conditions | Current implementation details that can be read from source |

Local implementation guidance belongs near source in `src/**/README.md`. Repeatable workflows belong in `skills/`. Machine-checkable rules belong in `scripts/`/types/build where practical.

## Source-of-truth rule

Do not duplicate a contract across multiple files. A document may point to the owner and summarize enough for navigation, but the owning file defines the rule.

If documentation conflicts with verified source/runtime behavior, investigate the mismatch and update the stale owner. Do not force source to match stale prose without confirming that the prose still represents an accepted contract.

See [`architecture/repository-knowledge-model.md`](architecture/repository-knowledge-model.md) for the full layering model.
