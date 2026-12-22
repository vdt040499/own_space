# Phase 0: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single Next.js app that starts with one command (app + local PostgreSQL), validates its environment at startup, answers `GET /health`, and passes lint, type check and tests locally and in CI.

**Architecture:** One Next.js App Router app at the repo root with `src/app`, `src/server` (server-only) and `src/lib` (shared, pure). PostgreSQL runs in Docker Compose for local development. Environment validation is a pure Zod function in `src/lib` (testable) wrapped by a server-only module that Next.js loads at startup through `instrumentation.ts`.

**Tech Stack:** Next.js (App Router, current stable), TypeScript strict, Tailwind CSS, ESLint (flat config from create-next-app), Prettier, Vitest, Zod, Docker Compose (PostgreSQL), pnpm, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-comic-video-site-design.md` (sections 5, 7 "Phase 0", 8, 9). Task list source: `PLAN.md` Phase 0.

## Global Constraints

- Use the current stable version of every package; check official docs before an unfamiliar API. Record installed versions in the Task 1 commit message.
- TypeScript strict mode. No `any` without a comment explaining why.
- No hardcoded config values: use constants or environment variables.
- Every new dependency is listed with its reason in the commit message and the phase report. Allowed in this phase: `zod` (input/env validation, required by CLAUDE.md), `vitest` (unit tests), `prettier` + `eslint-config-prettier` (formatting without lint conflicts), `server-only` (stops server modules leaking into client bundles).
- Secrets never committed. `.env.example` lists every variable from spec section 8 with empty values. `.env` is git-ignored.
- Only `NEXT_PUBLIC_CDN_URL` may use the `NEXT_PUBLIC_` prefix.
- Code, comments, commits in English. Small commits. Do not push. Do not add a `Co-Authored-By` trailer (owner's global rule).
- Do not start Phase 1 work (no design, no UI text, no Prisma).

**Decisions made by this plan (owner may override):**
- Package manager: pnpm. Node: active LTS, pinned in `.nvmrc`.
- Env validation in Phase 0 requires only `DATABASE_URL`, `SESSION_SECRET`, `APP_ORIGIN`. B2 and Bunny variables are added to the schema in the phase that uses them (4 and 5), so local dev does not need provider keys yet.
- `/health` returns `{ "status": "ok" }` without a database check. Phase 2 (Prisma) adds the DB ping.
- `SESSION_SECRET` must be at least 32 characters.

## Review Focus

1. A variable set to an empty string (as copied from `.env.example`) must count as missing, not as valid. Test in Task 2.
2. The startup error must name every missing or invalid variable at once, and must never print a variable's value (secrets). Test in Task 2.
3. `DATABASE_URL` or `APP_ORIGIN` that is not a valid URL must fail with the variable name. Test in Task 2.
4. Port 5432 already used on the developer's machine: the Postgres host port must be configurable (`POSTGRES_PORT`, default 5432). Check in Task 4.
5. `/health` must not expose environment values, versions or stack traces, and must not be cached. Test in Task 3.

---

### Task 1: Scaffold the app and repository

**Files:**
- Create (by generator): `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`
- Create: `.nvmrc`, `.prettierrc.json`, `.prettierignore`
- Modify: `.gitignore` (merge generator output with the existing file; keep `.env`, add `.env*.local`, keep `!.env.example`)

**Interfaces:**
- Produces: package scripts `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `format`, `format:check`. Path alias `@/*` → `src/*`.

- [ ] **Step 1: Check tools.** Run `node -v`, `pnpm -v`, `docker version`, `git --version`. Expected: Node is the active LTS, all four print versions. If one is missing, stop and tell the owner.
- [ ] **Step 2: Initialise git** with `git init -b main` in the project root (it is not a repo yet). The existing `CLAUDE.md`, `PLAN.md`, `PROMPTS.md`, `docs/` stay untouched.
- [ ] **Step 3: Generate the app in place** with `pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --no-turbopack` (adjust flags to the current CLI after reading `--help`; the generator may refuse a non-empty folder, in that case generate into a temp folder in the scratchpad and move files in). Do not overwrite existing `.md` files.
- [ ] **Step 4: Make TypeScript strict** in `tsconfig.json`: `strict: true`, plus `noUncheckedIndexedAccess: true` and `noImplicitOverride: true`.
- [ ] **Step 5: Add Prettier** (`prettier`, `eslint-config-prettier`), wire `eslint-config-prettier` last in `eslint.config.mjs`, add scripts `typecheck`, `format`, `format:check`. Write `.nvmrc` with the Node major version.
- [ ] **Step 6: Verify.** Run `pnpm lint && pnpm typecheck && pnpm format:check && pnpm build`. Expected: all exit 0.
- [ ] **Step 7: Commit** `chore: scaffold Next.js app with strict TypeScript, ESLint and Prettier` with installed versions of next, react, typescript, tailwindcss listed in the body.

### Task 2: Environment validation with Vitest

**Files:**
- Create: `vitest.config.ts`, `src/lib/env-schema.ts`, `src/lib/env-schema.test.ts`, `src/server/env.ts`, `src/instrumentation.ts`
- Modify: `package.json` (scripts `test`, `test:watch`)

**Interfaces:**
- Produces:
  - `src/lib/env-schema.ts`: `export const serverEnvSchema` (Zod object), `export type ServerEnv = z.infer<typeof serverEnvSchema>`, `export const MIN_SESSION_SECRET_LENGTH = 32`, `export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv` which throws `EnvValidationError`.
  - `export class EnvValidationError extends Error { readonly variables: string[] }` in the same file. Message format: `Invalid environment variables: NAME_A, NAME_B` followed by one line per variable with the reason, never the value.
  - `src/server/env.ts`: `import "server-only"`; `export const env: ServerEnv = parseServerEnv(process.env)`. Later phases import config only from here.
  - `src/instrumentation.ts`: `export async function register()` that imports `@/server/env` when `process.env.NEXT_RUNTIME === "nodejs"`, so a bad env stops startup.

- [ ] **Step 1: Install and configure Vitest** (`vitest`, `zod`, `server-only`). `vitest.config.ts`: `environment: "node"`, include `src/**/*.test.ts`, alias `@` → `src`. Add `"test": "vitest run"`.
- [ ] **Step 2: Write the failing tests** in `src/lib/env-schema.test.ts`, using a `validEnv` fixture (`DATABASE_URL: "postgresql://app:app@localhost:5432/app"`, `SESSION_SECRET: "x".repeat(32)`, `APP_ORIGIN: "http://localhost:3000"`):

```ts
it("returns typed values for a valid env", () => {
  expect(parseServerEnv(validEnv)).toEqual(validEnv);
});
it("treats empty strings as missing", () => {
  expect(() => parseServerEnv({ ...validEnv, SESSION_SECRET: "" }))
    .toThrow(/SESSION_SECRET/);
});
it("lists every missing variable in one error", () => {
  try { parseServerEnv({}); expect.fail(); }
  catch (e) {
    expect(e).toBeInstanceOf(EnvValidationError);
    expect((e as EnvValidationError).variables.sort())
      .toEqual(["APP_ORIGIN", "DATABASE_URL", "SESSION_SECRET"]);
  }
});
it("rejects a non-URL DATABASE_URL and APP_ORIGIN", () => {
  expect(() => parseServerEnv({ ...validEnv, DATABASE_URL: "nope" })).toThrow(/DATABASE_URL/);
  expect(() => parseServerEnv({ ...validEnv, APP_ORIGIN: "localhost" })).toThrow(/APP_ORIGIN/);
});
it("rejects a SESSION_SECRET shorter than 32 characters", () => {
  expect(() => parseServerEnv({ ...validEnv, SESSION_SECRET: "x".repeat(31) }))
    .toThrow(/SESSION_SECRET/);
});
it("never prints variable values", () => {
  const secret = "s3cr3t-value-that-is-too-short";
  try { parseServerEnv({ ...validEnv, SESSION_SECRET: secret }); expect.fail(); }
  catch (e) {
    expect(e).toBeInstanceOf(EnvValidationError);
    expect((e as Error).message).not.toContain(secret);
  }
});
it("ignores unrelated variables", () => {
  expect(parseServerEnv({ ...validEnv, PATH: "/usr/bin" })).toEqual(validEnv);
});
```

- [ ] **Step 3: Run** `pnpm test`. Expected: FAIL, module `./env-schema` not found.
- [ ] **Step 4: Implement** `src/lib/env-schema.ts` per Interfaces. Use `z.preprocess` (or equivalent) to turn `""` into `undefined`; build the error from `ZodError.issues` using only `path` and `message`. Add a JSDoc on `parseServerEnv`.
- [ ] **Step 5: Run** `pnpm test`. Expected: 7 passed.
- [ ] **Step 6: Wire startup** in `src/server/env.ts` and `src/instrumentation.ts`. Verify: with no `.env`, `pnpm dev` prints `Invalid environment variables: APP_ORIGIN, DATABASE_URL, SESSION_SECRET` and the server does not serve pages. Note the observed behaviour in the report.
- [ ] **Step 7: Run** `pnpm lint && pnpm typecheck && pnpm test`. Expected: all pass.
- [ ] **Step 8: Commit** `feat: validate server environment at startup` (body: why `zod`, `vitest`, `server-only` were added).

### Task 3: Health endpoint

**Files:**
- Create: `src/app/health/route.ts`, `src/app/health/route.test.ts`

**Interfaces:**
- Produces: `GET /health` → `200`, JSON `{ "status": "ok" }`, header `Cache-Control: no-store`. Phase 3 must keep `/health` reachable without login.

- [ ] **Step 1: Write the failing tests** calling the exported `GET()` handler directly:

```ts
it("returns 200 with status ok", async () => {
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
});
it("is not cacheable", async () => {
  expect((await GET()).headers.get("cache-control")).toBe("no-store");
});
```

- [ ] **Step 2: Run** `pnpm test src/app/health`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `export async function GET(): Promise<Response>` with `export const dynamic = "force-dynamic"`. Body is exactly `{ status: "ok" }`, nothing else.
- [ ] **Step 4: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: add /health endpoint`.

### Task 4: Local PostgreSQL and the one-command start

**Files:**
- Create: `docker-compose.yml`, `.env.example`
- Modify: `package.json` (scripts `db:up`, `db:down`, `dev`)

**Interfaces:**
- Produces: service `db` (official `postgres` image, current major), host port `${POSTGRES_PORT:-5432}`, named volume `pgdata`, healthcheck with `pg_isready`. Credentials from `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` in `.env` (no defaults for the password in the compose file).
- `.env.example`: every variable in spec section 8 plus `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, all empty, grouped with one comment line per group.
- Scripts: `"db:up": "docker compose up -d --wait db"`, `"db:down": "docker compose down"`, `"dev": "pnpm db:up && next dev"`.

- [ ] **Step 1: Write** `docker-compose.yml` and `.env.example` per Interfaces.
- [ ] **Step 2: Check `.env.example` is complete.** Run `grep -c "=" .env.example` and compare with spec section 8 (13 variables) + 4 Postgres variables = 17. Expected: 17, every value empty.
- [ ] **Step 3: Verify one-command start.** Copy `.env.example` to `.env`, fill local values, run `pnpm dev`, then `curl -i http://localhost:3000/health`. Expected: `HTTP/1.1 200`, body `{"status":"ok"}`, and `docker compose ps` shows `db` healthy.
- [ ] **Step 4: Verify the port override.** Set `POSTGRES_PORT=5433`, run `pnpm db:down && pnpm db:up`, then `docker compose port db 5432`. Expected: `0.0.0.0:5433`.
- [ ] **Step 5: Confirm `.env` is ignored:** `git status --short` does not list `.env`.
- [ ] **Step 6: Commit** `chore: add local PostgreSQL with Docker Compose and .env.example`.

### Task 5: CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `package.json` (script `check`)

**Interfaces:**
- Produces: `"check": "pnpm lint && pnpm typecheck && pnpm format:check && pnpm test"`. The workflow runs on `push` and `pull_request`: checkout, `pnpm/action-setup`, `actions/setup-node` with `node-version-file: .nvmrc` and pnpm cache, `pnpm install --frozen-lockfile`, `pnpm check`. It needs no secrets and no database.

- [ ] **Step 1: Write** `ci.yml` and the `check` script per Interfaces (use current major versions of the actions, checked on their GitHub pages).
- [ ] **Step 2: Run locally** `pnpm install --frozen-lockfile && pnpm check`. Expected: exit 0, test summary shows all tests passed.
- [ ] **Step 3: Tick Phase 0 tasks in `PLAN.md`** only for checks that passed.
- [ ] **Step 4: Commit** `ci: run lint, type check, format check and tests`.

### Phase report (after Task 5, then stop)

Show real output of: `pnpm check`, `curl -i http://localhost:3000/health`, the startup error with an empty `.env`. List anything not verified (CI itself has not run on GitHub because nothing is pushed). Wait for the owner's approval before Phase 1.
