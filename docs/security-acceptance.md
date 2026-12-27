# Security advisories: gates and accepted risks

## CI gates

The `Lint & Format` job (a required check) runs two audits:

| Command                                   | Scope                               | Fails on            |
| ----------------------------------------- | ----------------------------------- | ------------------- |
| `pnpm audit --audit-level=critical`       | whole tree, dev tools included      | any critical        |
| `pnpm audit --prod --audit-level=high`    | production dependencies only        | any high or critical |

Moderate and low advisories do not fail CI. They show up in Dependabot alerts and in
Dependabot's weekly update PRs (`.github/dependabot.yml`).

## When an advisory cannot be fixed yet

1. Try, in this order: bump the direct dependency within its major
   (`pnpm -r update <pkg>`), refresh the transitive inside its range
   (`pnpm update -r --depth Infinity <pkg>`), then a `pnpm.overrides` entry with a WHY
   comment and the condition for removing it.
2. If none works, add an entry below **and** the advisory id to
   `pnpm.auditConfig.ignoreGhsas` in the root `package.json`, so the gate stays meaningful
   for everything else.
3. Each entry states: path, reachability from production, patched version, why it is
   accepted, mitigation, and when to re-evaluate.

## Accepted risks

None. As of 2026-12-27 (#776), `pnpm audit --audit-level=high` reports no high or
critical advisory anywhere in the tree.

Entries removed in #776, because the advisory no longer appears: path-to-regexp, vite
(high and moderate), glob CLI, @nestjs/core, file-type, uuid. The NestJS 11 / Express 5
migration they were waiting for has already happened.
