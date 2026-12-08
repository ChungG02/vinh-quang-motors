---
name: review-platform-pr
description: Review a change to platform-web-emdash for architectural correctness, contract regressions, upstream/runtime risk, and unjustified promotion of reference-site design into shared Platform rules. Use for Pull Request review, pre-merge review, or checking a coding-agent change against repository invariants.
---

# Workflow

## Scope the review

Inspect the diff first. Load only contracts/ADRs relevant to changed owners.

Use source and executable verification as higher-authority evidence than comments or examples.

## Review in this order

### 1. Correctness and runtime risk

Look for:

- broken status/error behavior;
- dropped cache dependencies;
- lost `entry.edit` metadata;
- incorrect URL/locale handling;
- unsafe generated/raw HTML behavior;
- EmDash/Astro/Cloudflare contract misuse.

### 2. Ownership and dependencies

Check:

- source owner is appropriate;
- no forbidden/deep imports;
- manifests are updated;
- no new legacy layer or generic site bucket;
- no query logic leaked into IntelCloud presentation.

### 3. Reuse quality

Reject abstraction that exists only to reduce line count or mirror one reference design.

Ask whether shared code is reusable independently of current copy/layout/branding. Do not reject a client/reference composition simply because it differs from the current default design.

### 4. Model and generated artifacts

When seed/model changes, trace generated types, routes, search, taxonomy, URL policy, renderers, and regression data.

### 5. Verification evidence

Check that the relevant commands were run and that claims do not exceed what those commands prove.

Remember: `verify:foundation` validates canonical Platform presentation inventory. It is not a universal visual/client specification.

## Suggested commands

```powershell
pnpm verify:architecture:strict
pnpm verify:foundation
pnpm seed:validate
pnpm typecheck
pnpm build
```

Use only the subset relevant to the diff during iteration; require the appropriate aggregate gate before merge/release.

## Output

Report findings by severity with exact files/behavior. Separate:

- confirmed defect;
- contract/document mismatch;
- candidate improvement requiring evidence.

Do not turn subjective design preference into an architecture defect.
