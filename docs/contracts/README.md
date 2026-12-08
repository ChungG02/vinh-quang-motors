# Contracts

Contracts define rules that valid implementations must preserve. They are more authoritative than examples, reference-site composition, or task skills.

## Contract index

- [`dependency-and-public-api.md`](dependency-and-public-api.md): dependency direction, aliases, public manifests, private query implementation.
- [`data-flow.md`](data-flow.md): query ownership, error/status semantics, cache dependencies, edit metadata, URL/locale ownership.
- [`content-model.md`](content-model.md): default Platform Content Model and safe evolution.
- [`site-shell.md`](site-shell.md): boundary between document orchestration and site shell.
- [`structure-grammar.md`](structure-grammar.md): neutral layout primitive semantics.
- [`verification.md`](verification.md): what each automated gate proves and what it does not prove.

## Contract discipline

A contract should describe an invariant or interface, not the current visual design of the reference site.

When a contract changes intentionally:

1. change the owning contract;
2. update the relevant ADR if the underlying decision changed;
3. update executable verification when the rule is machine-checkable;
4. update affected source and source-local guidance in the same change.
