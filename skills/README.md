# Repo-local agent skills

`skills/` contains repeatable engineering workflows that are tightly coupled to this repository and version with the codebase.

A skill is a workflow, not a second architecture document. `SKILL.md` should point to the authoritative contract/ADR/source it needs and avoid copying large rule sets.

## Available skills

| Skill | Use for |
| --- | --- |
| `architecture-review` | Placement, dependency, Public API, or boundary changes |
| `add-or-promote-capability` | Add/promote shared query or semantic capability without premature abstraction |
| `evolve-content-model` | Change default collections, fields, taxonomies, or Page Blocks |
| `refactor-route` | Refactor route orchestration while preserving request/data behavior |
| `review-platform-pr` | Review a Platform change against contracts and regressions |
| `upgrade-emdash` | Upgrade EmDash/Astro/Cloudflare compatibility deliberately |

## Design rules for skills

- Keep trigger conditions in YAML `description`.
- Keep the body procedural and compact.
- Load only task-relevant contracts.
- Do not treat current reference-site art direction as a reusable Platform rule.
- Prefer source/verifier evidence over prose if they conflict.
- Do not invent a new reusable workflow until repeated work or a fragile process justifies one.
