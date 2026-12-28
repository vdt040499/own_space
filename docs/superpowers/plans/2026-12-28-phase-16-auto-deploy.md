# Automatic Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A push to `main` that passes CI updates the live site.

**Architecture:** A `deploy` job in CI sends the commit hash over SSH. The key can only start `deploy/remote-update.sh`, which runs `deploy/update.sh --commit <hash>` and keeps the output on the VPS.

**Tech Stack:** Bash, GitHub Actions, Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-auto-deploy-design.md`

## Global Constraints

- The Actions log is public: no domain, address, log output or `.env` value may reach it.
- `deploy/update.sh` with no option, and with `--rebuild`, keeps working as before.
- Nothing is pushed and the VPS is not touched: the owner does both.

## Review Focus

- The same commit is sent again after a failed build: it must be built again, not skipped.
- An older commit arrives after a newer one: skipped, and the site does not go back.
- The SSH command is empty, a shell command, or a hash with something after it: refused.
- Removing old images fails: the update still counts as done.
- The update fails: the job is red, and says which log to open without showing it.

---

### Task 1: `update.sh --commit`, the lock and old images

**Files:** Modify `deploy/update.sh`. Test: `test/deploy.test.ts`.

**Interfaces:** Produces `deploy/update.sh [--rebuild] [--commit <40 hex>]`. On success the output has one line `RESULT: deployed`, `RESULT: unchanged` or `RESULT: skipped`. Settings: `LOCK_WAIT_SECONDS` (600), `KEEP_IMAGES` (3), `KEEP_BUILD_CACHE` (`168h`).

- [ ] **Step 1:** Tests that run the real script against a temporary origin and clone, with fake `docker`, `curl` and `flock` on `PATH`: deploys the given commit and not a newer one on `main`; refuses a commit that is not on `main`; skips an older one; builds the same commit again after a failed build, with `APP_IMAGE_TAG` unchanged by the failure; stops when the lock is taken; removes all but the 3 newest images and never the live one; a failed removal does not fail the update; no option still takes the newest `main`; a change in `.github` only does not build.
- [ ] **Step 2:** Run `pnpm vitest run --project unit test/deploy.test.ts`. Expected: the new behaviour fails.
- [ ] **Step 3:** Implement. The lock is `flock` on a file in `.git`. Build cache not used for `KEEP_BUILD_CACHE` goes too, since it holds on to the disk space of removed images.
- [ ] **Step 4:** Run the tests. Expected: pass. Commit.

### Task 2: `deploy/remote-update.sh`

**Files:** Create `deploy/remote-update.sh` (mode 755). Test: `test/deploy.test.ts`.

**Interfaces:** Consumes `RESULT:` lines from Task 1. Reads the hash from `SSH_ORIGINAL_COMMAND`. Writes `$LOG_DIR/<time>-<short hash>.log` (`LOG_DIR` is `/var/log/own-space`, the newest `KEEP_LOGS`, 20, stay).

- [ ] **Step 1:** Tests: refuses bad commands without running anything; success prints the result only; failure exits non-zero and names the log; neither prints the domain or the app's log lines, and the log file has them.
- [ ] **Step 2:** Run, expect failure. Implement. Run, expect pass. Commit.

### Task 3: The CI job and the guide

**Files:** Modify `.github/workflows/ci.yml`, `docs/deploy.md`, `PLAN.md`.

- [ ] **Step 1:** Job `deploy`: `needs: [check, db, docker]`, only for a push to `main` while the repository variable `AUTO_DEPLOY` is `on`, environment `production`, concurrency group `deploy-production` without cancelling. Secrets: `DEPLOY_HOST`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`. The variable keeps the job off until the VPS is ready, and pauses it later.
- [ ] **Step 2:** Guide: one-time setup, daily use, when it fails, pausing, and reverting on `main` after a rollback.
- [ ] **Step 3:** `pnpm check`. Commit.
