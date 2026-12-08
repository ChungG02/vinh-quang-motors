# Repository knowledge manifest

This manifest helps coding agents locate the authoritative context for a task. It is a navigation index, not a second copy of the rules.

## Entry points

| Path | Purpose |
| --- | --- |
| `AGENTS.md` | Operational repository instructions and task routing |
| `README.md` | Human/agent repository overview |
| `docs/architecture/current-architecture.md` | Current responsibility map, shared locale topology, and dependency model |
| `docs/architecture/repository-knowledge-model.md` | Where repository knowledge belongs |

## Contracts

| Path | Owns |
| --- | --- |
| `docs/contracts/dependency-and-public-api.md` | Import direction, aliases, Public API boundaries |
| `docs/contracts/data-flow.md` | Query ownership, cache/status/edit/URL/locale/translation flow |
| `docs/contracts/content-model.md` | Default Platform Content Model and evolution rules |
| `docs/contracts/site-shell.md` | `Base.astro` ↔ shell boundary, exact-locale menus, footer widgets |
| `docs/contracts/structure-grammar.md` | Neutral layout grammar and primitive-selection rules |
| `docs/contracts/verification.md` | Source/build/runtime/i18n/shell verification gates |

## Source-local guides

| Path | Scope |
| --- | --- |
| `src/components/README.md` | Semantic presentation domains and component rules |
| `src/queries/README.md` | Promoted shared I/O capabilities |
| `src/site/README.md` | Site config/messages/locale/shell/composition rules |
| `src/structure/README.md` | Structure primitive API/selection reference |

## Decisions

See `docs/decisions/README.md` for the ADR index. ADRs explain why accepted boundaries exist; contracts define the current rule. Shared locale routing and strict public-locale behavior are recorded in ADR 0009.

## Workflows

See `skills/README.md` for repo-local task workflows. Skills should reference the documents above rather than redefine their contracts.
