# Repository knowledge model

## Goal

The repository should be self-describing enough that a new developer or coding agent can locate the relevant rule, make a bounded change, and produce verification evidence without loading project-wide strategy/history into the coding context.

## Layers

```text
Project / external knowledge
  strategy, research, long-form history, planning
                    │
                    ▼
Repository engineering context
  AGENTS.md
      │
      ├── docs/architecture/
      ├── docs/contracts/
      ├── docs/decisions/
      ├── skills/
      └── src/**/README.md
                    │
                    ▼
Implementation + executable checks
  src/ + scripts/ + types + build
```

## Ownership by artifact

| Artifact | Owns |
| --- | --- |
| `AGENTS.md` | Short operational rules, task routing, definition of done |
| `docs/architecture/` | Current structural model |
| `docs/contracts/` | Enforceable interaction/invariant rules |
| `docs/decisions/` | Accepted reasoning, trade-offs, revisit conditions |
| `skills/` | Repeatable task workflows |
| `src/**/README.md` | Local implementation guidance close to code |
| `scripts/`, types, build | Machine-checkable/executable truth |
| Project knowledge system | Strategy, research, planning, long historical context |

## Agent loading strategy

Do not require every agent to read the full repository documentation before every edit.

`AGENTS.md` should route the agent to the smallest relevant context. A route refactor may need data-flow and dependency contracts; a CSS-only adjustment normally does not need Content Model ADRs; an upstream upgrade needs the upgrade skill and runtime contracts.

This keeps context small while preserving discoverability.

## From reasoning to repository truth

When a project-level insight becomes stable engineering knowledge, place it once in the correct repository owner:

- operational rule → `AGENTS.md`;
- current structural model → `docs/architecture/`;
- enforceable interface/dependency rule → `docs/contracts/`;
- decision with meaningful trade-off → `docs/decisions/`;
- repeatable workflow → `skills/`;
- local implementation rule → source-local README;
- statically verifiable invariant → script/type/test/build rule.

Do not copy long project notes into the repository.

## Anti-divergence rules

- One concept has one authoritative owner.
- Other files may link to that owner and summarize only enough to route the reader.
- Do not duplicate verifier implementation details in prose.
- Do not encode reference-site visual choices as architecture or contract.
- ADRs preserve why a decision was made; they are not the live API reference.
- If source/runtime evidence contradicts a document, investigate and update the stale owner rather than silently reconciling the mismatch.

## Reference implementation and examples

Examples are lower-authority context than contracts. A current composition can demonstrate that a primitive/component works without becoming the preferred design for another site.

Agents must distinguish:

- **invariant**: must stay true across valid implementations;
- **current Platform inventory**: capabilities exercised by the canonical reference app;
- **example/reference design**: replaceable art direction;
- **candidate**: idea not yet accepted or implemented.
