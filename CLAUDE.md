# Project rules

A private website for the owner's own comics and videos, read by a few friends. The audience is in Vietnam, mostly on mobile.
The full design is in `docs/superpowers/specs/2026-12-22-comic-video-site-design.md`.
The task list is in `PLAN.md`. Read it before starting any work.

## Stack

| Part | Choice |
|---|---|
| App | One Next.js app (App Router), TypeScript, Tailwind CSS, shadcn/ui. Server actions and route handlers are the backend. |
| Database | PostgreSQL + Prisma |
| Image processing | `sharp` on the server, run in the background inside the Node process. No job queue. |
| Images | Backblaze B2, through the S3-compatible API, with a CDN in front of the public bucket |
| Videos | Bunny Stream |
| Tests | Vitest for units, Playwright for main user flows |

Use the current stable version of each package. Check the official docs before using an API you are unsure about. Do not guess.

## Structure

```text
src/app           Pages, /admin, route handlers
src/server        Server-only code: services (StorageService, VideoService), auth, jobs
src/lib           Zod schemas, types, and helpers shared by client and server
prisma            Schema and migrations
```

Folder names inside `src` may be adjusted in Phase 0. Server-only code must never be imported by client components.

## Ways of working

1. Work on one phase of `PLAN.md` at a time. Stop at the end of each phase and wait for my approval.
2. Before coding a phase, list the files you will create or change.
3. Tick a task in `PLAN.md` only after its check passes.
4. Run lint, type check and tests before saying a phase is done. Show the real output.
5. If something fails or is not finished, say so clearly.
6. Do not add a dependency without telling me why it is needed.
7. Ask me before running a destructive command, a paid action or a production deployment.
8. Make small commits with clear English messages. Do not push unless I ask.

## Code rules

- TypeScript strict mode. No `any` without a comment that explains why.
- Validate all input of server actions and route handlers with Zod schemas from `src/lib`.
- Keep storage code behind `StorageService` and video code behind `VideoService`, so providers can be changed.
- Store object keys in the database, never full URLs. Build URLs from environment variables.
- Delete stored files and videos only through `src/server/jobs/deletions.ts`. List them in the transaction that drops the last reference, after its rows have changed, and start the deletion after the commit. Files that never got a row go through `discardFiles`.
- All UI text is English and lives in one messages file (`src/messages/en.ts`). Code, comments and commits are in English.

## Security rules

- Never commit secrets. Keep `.env.example` updated with empty values.
- B2 and Bunny keys exist only in server-only code. Never expose them through a `NEXT_PUBLIC_` variable.
- The whole site requires login and sends `noindex`. Every admin page, server action and route handler needs an authentication check and an `ADMIN` role check on the server, not only in the UI.
- There is one `ADMIN` (the owner) and one `READER` account per friend. The `ADMIN` account is created by a command, `READER` accounts on the admin People page. There is no default password: generated ones are random and shown once.
- Downloads need `requireDownloader`: the `ADMIN` always may, a `READER` only with `canDownload`. Link to them with a plain `<a>`, never `<Link>`, which would prefetch the file.
- The import API (`/api/import`) has no session: every route there is built with `importRoute`, which checks a device token. A token can create owner-only drafts and upload their files. It never publishes, changes or deletes a title.
- Images of owner-only titles never go to the public bucket. Ask `imageBucket` where an image belongs, and `titleImageUrl` for its address.
- Files upload directly from the browser to storage. After an upload, the server checks the real size and file type (not the file extension).
- Do not trust webhook data. Use it only as a signal, then fetch the real status from the provider's API.

## Content rules

- Only admins can upload. There are no public uploads in this version.
- Every title needs a rights note (owner, license or permission) and an age rating before it can be published. For the owner's own work, a short line such as "Original work by the owner" is enough.
- No explicit sexual content for readers. Titles marked owner-only are visible to the ADMIN only.
- Do not build scrapers. The import API accepts only drafts of the owner's own work or work used with the creator's permission, each with a rights note. Use original placeholder content for seed data.
- If you reuse code from a template, check its license and record it in `THIRD_PARTY.md`.
