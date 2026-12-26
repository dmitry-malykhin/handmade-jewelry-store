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
