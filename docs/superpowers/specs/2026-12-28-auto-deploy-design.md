# Automatic deployment

Approved by the owner on 2026-12-28.

## Why

Merging into `main` should update the live site. Today the owner logs in to the VPS and runs `deploy/update.sh` by hand.

## Goals

- A push to `main` deploys that commit once the CI jobs `check`, `db` and `docker` pass.
- The result (deployed, or failed) shows on the commit in GitHub.
- `deploy/update.sh` still works by hand.

## Non-goals

- Automatic rollback. The owner rolls back by hand (`docs/deploy.md` section 9).
- A staging site, or building images outside the VPS.

## Must not happen

- The domain, the VPS address or app logs appear in the Actions log: the repository is public.
- A commit that has not passed CI is deployed by the pipeline.
- A leaked deploy key gives a shell on the VPS.

## Approaches

| Approach | Trade-off |
|---|---|
| **GitHub Actions calls the VPS over SSH** (chosen) | Reuses `update.sh` and shows the result in GitHub. Needs one key in GitHub, limited to one command. |
| The VPS checks `main` on a timer | No key in GitHub, but a failed deployment is easy to miss. |
| Build in GitHub, pull the image on the VPS | Light on the 2 GB VPS, but needs a registry and a new build setup. Worth it if building on the VPS becomes too slow. |

## Design

1. **CI:** a `deploy` job in `.github/workflows/ci.yml`. It needs the three other jobs, runs only on a push to `main`, and never runs twice at once. It sends the commit's full hash over SSH. Address and key are secrets of a `production` environment limited to `main`.
2. **VPS entry point:** the key is tied to one script with `restrict,command=` in `authorized_keys`. The script accepts only a 40-character commit hash, writes the full output to a log file on the VPS and sends back a short result without the domain.
3. **`update.sh`:** gets a `--commit <hash>` option. The commit must be on `main`. A commit older than the one checked out is skipped. A lock keeps two updates from running together.
4. **Disk:** after a successful update, the 3 newest `app` and `tools` images stay for rollback, along with the live one. Older ones go.

## Accepted

- Migrations run without a person watching, after a database backup.
- The app restarts on each deployment. A chapter being processed then becomes `FAILED` and needs Retry.
- The first automatic deployment brings everything on `main` that the VPS does not have yet, including Phase 15.

## Who does what

The code and the guide are part of this work. The owner does the one-time setup (key, `authorized_keys`, GitHub secrets) and the push.
