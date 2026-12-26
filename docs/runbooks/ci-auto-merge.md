# CI auto-merge: push → PR → checks → merge

Flow: push to `feature/**`, `fix/**`, `chore/**` or `docs/**` → [auto-pr.yml](../../.github/workflows/auto-pr.yml)
opens a ready PR (title = first line of the head commit, `Closes #N` from `issue-N` in the branch name)
and enables auto-merge (squash) → [ci.yml](../../.github/workflows/ci.yml) runs → GitHub merges
when every required check in the `protect-main` ruleset is green → `push: main` workflows run.

A red check leaves the PR open: push a fix to the same branch, auto-merge stays on.
To stop a merge: `gh pr merge <N> --disable-auto` or convert the PR to draft.

## One-time setup

### 1. `AUTOMERGE_TOKEN` secret

Why not `GITHUB_TOKEN`: GitHub does not start workflows from events made with it, so a PR opened
with it gets no CI, and its merge does not trigger CI on `main` or deploys.

1. Sign in as the repo owner (`dmitry-malykhin`). Fine-grained tokens only reach repos of their owner.
2. Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: Only select repositories → `handmade-jewelry-store`
   - Permissions: Contents: Read and write, Pull requests: Read and write
   - Expiration: up to 1 year (put a reminder to rotate)
3. In the repo folder: `gh secret set AUTOMERGE_TOKEN` and paste the token (input is hidden).

### 2. Repo settings and ruleset (#716)

Order matters: required checks first, then `allow_auto_merge`. With auto-merge on and no required
checks a PR merges the moment it is opened.

Applied 2026-12-26 via API (ruleset `protect-main`, id 14128683):

- Required status checks (GitHub Actions): `Lint & Format`, `Production Build (web)`,
  `Unit & Component Tests (web)`, `Unit Tests (api)`, `E2E Tests (Playwright)`,
  `API smoke (Postgres)` (#732: boots the built API against Postgres and runs
  [scripts/api-smoke.sh](../../scripts/api-smoke.sh)), `Docker images` (#737: builds the
  api and web images).
  E2E is skipped on PRs without frontend changes, API smoke on PRs without backend changes,
  Docker images on PRs that touch neither Dockerfiles nor dependencies; a skipped job counts
  as passing.
- Not strict (branch need not be up to date with `main`): GitHub does not update branches for
  auto-merge, so strict mode would stall every PR opened before the previous merge.
- Merge method: squash only. Repo: `allow_auto_merge=true`, `delete_branch_on_merge=true`.

Re-apply or change:

```bash
gh api repos/dmitry-malykhin/handmade-jewelry-store/rulesets/14128683 > ruleset.json   # edit
gh api -X PUT repos/dmitry-malykhin/handmade-jewelry-store/rulesets/14128683 --input ruleset.json
gh api -X PATCH repos/dmitry-malykhin/handmade-jewelry-store -F allow_auto_merge=true
```

Job names are the check names: renaming a job in `ci.yml` without updating the ruleset blocks
every PR (the renamed check never reports).

## Board

Project #5 built-in workflows "Pull request merged" and "Item closed" move cards to Done.
`Closes #N` in the PR body closes the issue on merge; if it did not, close it by hand.
