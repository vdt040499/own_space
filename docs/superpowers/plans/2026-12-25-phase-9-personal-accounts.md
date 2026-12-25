# Phase 9: Personal Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each friend has their own login that the owner manages from a phone, and continues reading on any device.

**Architecture:** The existing `User` and `Session` tables already allow many accounts, so accounts need two new columns, an admin page and an Account page. Progress stays in localStorage, which every page keeps reading. One route, `POST /api/progress`, merges the browser's entries with a new `Progress` table and answers with the result. Accounts marked `shared` never use that route.

**Tech Stack:** Next.js 16.5.3 (App Router, `cacheComponents`, `authInterrupts`), React 19.3, Prisma 7.10.1 with PostgreSQL 19, Zod 4, Tailwind 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-25-personal-accounts-design.md`

## Global Constraints

- No new dependency. No inline styles: Tailwind only, with the classes in `src/components/form-styles.ts`, `Panel`, `PageHeading` and `Button`.
- All UI text is English and lives in `src/messages/en.ts`. Exact texts are in the tasks.
- Input of every action and route is checked with a Zod schema from `src/lib`. Schemas that reach the browser import `z` from `src/lib/zod.ts`.
- Files under `src/app/admin/**/actions.ts` export only `adminAction(…)` constants. `test/require-auth.test.ts` enforces this.
- `src/server/auth/users.ts` keeps no `server-only` import: the `pnpm user:upsert` command loads it.
- The People page and its actions touch `READER` rows only. The role is part of every `where`.
- Passwords: 12 characters or more (`PASSWORD_MIN_LENGTH`). Generated ones are 16 random characters (80 bits), stored as a hash, never logged, returned once.
- The migration only adds things.
- Commit messages are in English and have no `Co-Authored-By` line. Do not push.
- Tests: `pnpm check` after every task. Never run `pnpm test:db` and `pnpm e2e` at the same time: they share one database. Port 3200 must be free for e2e. Never stop the owner's server on port 3000 and never build into `.next`.

**Facts this plan relies on** (checked on 2026-12-25 in `node_modules/next/dist/docs`):
- `unauthorized()` works in Route Handlers and answers 401. It needs `authInterrupts`, which is already on.
- Next checks the `Origin` header for server actions only, and lets a request without that header through. A plain route has no check.
- With `cacheComponents`, a page you leave is hidden, not removed. Its effects are cleaned up while it has no layout, so every element then measures 0. **Never work out the current page inside the reader's effect cleanup**: it would always give the last page.

**Decisions made by this plan** (the owner may override):
- "Once per browser" for taking over old history is a marker, `os.progress.claimed.v1`, set by the first personal account on that browser.
- The browser always sends all of its entries (50 at most, about 5 KB), so whatever failed before goes along by itself.
- **New password** asks first, like Delete, because it logs the friend out everywhere.
- A phone whose clock runs behind loses to newer saves from another device. Phones set their clock by themselves, so this is accepted.

## Review Focus

1. **One damaged entry in the browser** (a page of 3.5, an old slug form) must not stop all other titles from being copied. Task 6.
2. **Changing accounts in the same tab**, without a reload: the second friend sees and sends nothing of the first one's. Task 7.
3. **The same title twice in one request** must not end in an error; the newest wins. Task 5.
4. **A title that is unpublished and later published again**: its progress is hidden meanwhile and comes back. Task 5.
5. **Adding an email that already exists**, also with capitals or spaces, or the owner's own: a clear message, and the existing account and its password stay untouched. Task 2.

## File map

| File | Responsibility |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261226120000_personal_accounts/migration.sql` | `User.blockedAt`, `User.shared`, `Progress` |
| `src/server/auth/session.ts`, `login.ts`, `users.ts`, `require.ts` | blocked and shared accounts; `requireApiUser` |
| `src/server/auth/generate-password.ts` (new) | the random password |
| `src/server/auth/change-password.ts` (new) | a user changes their own password |
| `src/server/admin/people.ts` (new) | list, add, new password, block, unblock, delete |
| `src/lib/auth-schemas.ts`, `src/lib/last-active.ts` (new) | input schemas; "today", "3 weeks ago" |
| `src/app/admin/people/{page,loading,actions}` (new) | the People page |
| `src/components/admin/people-manager.tsx`, `login-details.tsx` (new), `admin-nav.tsx` | its UI and link |
| `src/app/(site)/account/{page.tsx,actions.ts}` (new), `src/components/change-password-form.tsx` (new), `site-header.tsx` | the Account page and its icon |
| `src/lib/progress-schemas.ts`, `src/lib/chapter-limits.ts` (new) | the wire format of progress |
| `src/server/progress/merge.ts` (new), `src/app/api/progress/route.ts` (new) | merging on the server |
| `src/server/http/read-limited.ts`, `same-origin.ts` (new) | body limit (moved out of the webhook), origin check |
| `src/lib/reading-progress.ts`, `src/lib/progress-sync.ts` (new), `src/components/use-progress-sync.ts` (new) | history per account, and copying it |
| `reader.tsx`, `recent-row.tsx`, `resume-button.tsx`, `save-viewed.tsx`, `video-details.tsx`, `album-details.tsx` and their pages | pass `account` along |
| `src/proxy.ts`, `src/lib/routes.ts`, `src/messages/en.ts` | 401 for API paths; new paths; texts |
| `e2e/people.spec.ts`, `e2e/accounts.spec.ts`, `e2e/support/people.ts` (new) | main flows |
| `docs/deploy.md`, `docs/deploy-notes.md`, `PLAN.md` | accounts and moving over |

---

### Task 1: Accounts can be blocked or shared

**Files:**
- Modify: `prisma/schema.prisma`, `src/server/auth/session.ts`, `src/server/auth/login.ts`, `src/server/auth/users.ts`, `test/clean-database.ts`, `e2e/prepare-database.ts`
- Create: `prisma/migrations/20261226120000_personal_accounts/migration.sql`
- Test: `src/server/auth/{session,login,users}.db.test.ts`

**Interfaces:**
- Produces: `SessionUser = { id; email; name; role; shared: boolean }`; Prisma fields `User.blockedAt: DateTime?`, `User.shared: Boolean`; Prisma model `Progress`.

- [ ] **Step 1: Schema and migration.** Add to `User`: `blockedAt DateTime?`, `shared Boolean @default(false)`, `progress Progress[]`; add `progress Progress[]` to `Title`; and:

```prisma
/// Where one user stopped in one title. The browser keeps a copy.
model Progress {
  userId        String
  titleId       String
  chapterNumber Decimal  @db.Decimal(7, 2)
  page          Int
  pageCount     Int?
  viewedAt      DateTime

  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)
  title Title @relation(fields: [titleId], references: [id], onDelete: Cascade)

  @@id([userId, titleId])
  @@index([userId, viewedAt])
  @@index([titleId])
}
```

Make the SQL with `pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, then add by hand, with comments in the style of `20261225120000_photo_albums`:

```sql
-- Until now every READER login was given to several friends at once.
UPDATE "User" SET "shared" = true WHERE "role" = 'READER';

ALTER TABLE "Progress" ADD CONSTRAINT "Progress_is_a_place"
  CHECK ("chapterNumber" > 0 AND "page" > 0 AND ("pageCount" IS NULL OR "pageCount" > 0));
```

- [ ] **Step 2: Write the failing tests**

```ts
// session.db.test.ts; "finds the user…" now also expects shared: false
it("refuses a blocked user on the next request", async () => {
  const user = await makeUser();
  const { token } = await createSession(user.id);
  await db.user.update({ where: { id: user.id }, data: { blockedAt: new Date() } });
  expect(await findSessionUser(token)).toBeNull();
});

// login.db.test.ts
it("answers a blocked user like a wrong password and creates no session", async () => {
  await db.user.update({ where: { email: EMAIL }, data: { blockedAt: new Date() } });
  const { deps: d, verify } = deps();
  const result = await attemptLogin({ email: EMAIL, password: PASSWORD }, "1.1.1.1", d);
  expect(result).toEqual({ ok: false, error: "invalid" });
  expect(verify).toHaveBeenCalledTimes(1);
  expect(await db.session.count()).toBe(0);
});

// users.db.test.ts
it("unblocks an account but leaves it shared", async () => {
  const { id } = await upsertUser({ ...base, password: "first password 1" }, db);
  await db.user.update({ where: { id }, data: { blockedAt: new Date(), shared: true } });
  await upsertUser({ ...base, password: "second password 2" }, db);
  const row = await db.user.findUniqueOrThrow({ where: { id } });
  expect(row).toMatchObject({ blockedAt: null, shared: true });
});
```

- [ ] **Step 3:** Run `pnpm prisma generate && pnpm test:db src/server/auth`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement.** `findSessionUser` returns null when `user.blockedAt` is set. `attemptLogin` treats a blocked user as a failed login **after** `verify` ran, so the time does not tell. `upsertUser` sets `blockedAt: null` when it updates and never writes `shared`. `cleanDatabase` empties `progress` first.
- [ ] **Step 5: Keep the existing e2e tests valid.** In `e2e/prepare-database.ts`, after creating the reader, set `shared: true` on that row. The tests of three widths run in parallel on this one account and must not share progress.
- [ ] **Step 6:** Run `pnpm test:db src/server/auth`. Expected: PASS.
- [ ] **Step 7: Bring the development database along.** Run `pnpm prisma migrate deploy`. With a throwaway script, print users grouped by role and `shared`. Expected: every `READER` true, `ADMIN` false. Then `pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Expected: exit code 0. Tell the owner to restart `pnpm dev`, which holds the old Prisma client.
- [ ] **Step 8:** `pnpm check`, then commit `feat(auth): let accounts be blocked or marked as shared`.

---

### Task 2: Managing friends on the server

**Files:**
- Create: `src/server/auth/generate-password.ts`, `src/server/admin/people.ts`, `src/lib/last-active.ts`
- Modify: `src/lib/auth-schemas.ts`, `src/lib/action-result.ts`, `src/messages/en.ts`
- Test: `src/server/auth/generate-password.test.ts`, `src/server/admin/people.db.test.ts`, `src/lib/last-active.test.ts`, `src/lib/auth-schemas.test.ts`

**Interfaces:**
- Consumes: `hashPassword(password)`, `isUniqueViolation(error)`, `isNotFound(error)` from `src/server/admin/genres.ts`.
- Produces:

```ts
// auth-schemas.ts
export const personInput = userUpsertInput.pick({ name: true, email: true });
export type PersonInput = z.infer<typeof personInput>;
// generate-password.ts
export function generatePassword(): string;
// people.ts
export type LoginDetails = { name: string; email: string; password: string };
export type Person = {
  id: string; name: string; email: string; shared: boolean; blocked: boolean;
  lastActiveAt: Date | null; devices: number;
};
export function listPeople(db: PrismaClient, now?: Date): Promise<Person[]>;
export function addPerson(input: PersonInput, db: PrismaClient): Promise<ActionResult<LoginDetails>>;
export function resetPassword(input: { id: string }, db: PrismaClient): Promise<ActionResult<LoginDetails>>;
export function blockPerson(input: { id: string }, db: PrismaClient): Promise<ActionResult<null>>;
export function unblockPerson(input: { id: string }, db: PrismaClient): Promise<ActionResult<null>>;
export function deletePerson(input: { id: string }, db: PrismaClient): Promise<ActionResult<null>>;
// last-active.ts
export function lastActiveLabel(date: Date, now?: number): string;
```

- `AdminErrorCode` gets `"email_taken"`, with the text "This email already has an account."

- [ ] **Step 1: Write the failing tests**

```ts
// generate-password.test.ts
it("is four groups of four easy-to-type characters", () => {
  // No l, o, 0 or 1: they look alike on a phone.
  expect(generatePassword()).toMatch(/^[a-kmnp-z2-9]{4}(-[a-kmnp-z2-9]{4}){3}$/);
});
it("does not repeat", () => {
  expect(new Set(Array.from({ length: 1000 }, generatePassword)).size).toBe(1000);
});

// last-active.test.ts: elapsed time from a fixed `now`
it.each([
  [0, "today"], [23 * HOUR, "today"], [DAY, "yesterday"], [3 * DAY, "3 days ago"],
  [21 * DAY, "3 weeks ago"], [90 * DAY, "3 months ago"], [-HOUR, "today"],
])("%d ms ago is %s", (ago, label) => {
  expect(lastActiveLabel(new Date(NOW - ago), NOW)).toBe(label);
});

// auth-schemas.test.ts
expect(personInput.parse({ name: " Minh ", email: " Minh@Example.com " }))
  .toEqual({ name: "Minh", email: "minh@example.com" });
```

`people.db.test.ts`, one test per line:
  - `addPerson` makes a `READER` with `shared: false`; `verifyPassword(details.password, row.passwordHash)` is true.
  - `addPerson` with an existing email gives `{ ok: false, error: "email_taken" }`, and that row's `passwordHash`, `role` and `displayName` are unchanged. Run it for a friend's email and for the `ADMIN`'s.
  - `resetPassword`: the new password verifies, the old one does not, and an earlier token gives `null` from `findSessionUser`.
  - `blockPerson` sets `blockedAt` and leaves no session; `unblockPerson` clears it; the friend's `Progress` row survives both.
  - `deletePerson` removes the user, the sessions and the progress.
  - `it.each([resetPassword, blockPerson, unblockPerson, deletePerson])` with the **`ADMIN`'s id** gives `{ ok: false, error: "not_found" }`, and the `ADMIN` row and session are unchanged.
  - `listPeople` leaves out the `ADMIN`, sorts by name, counts only sessions with `expiresAt > now` as devices, and gives as `lastActiveAt` the newer of the newest such session's `createdAt` and the newest `viewedAt`, or `null`.

- [ ] **Step 2:** Run `pnpm test` and `pnpm test:db src/server/admin/people.db.test.ts`. Expected: the new tests FAIL (modules missing).
- [ ] **Step 3: Implement.** The password alphabet is `abcdefghijkmnpqrstuvwxyz23456789`: exactly 32 characters, so `randomBytes(16)` with `byte & 31` has no bias. Every write filters on `{ id, role: "READER" }`. Changing the row and deleting its sessions happen in one transaction. `lastActiveLabel` counts whole days that have passed: 0 or less is "today", under 14 days, under 60 weeks, else months, through `Intl.RelativeTimeFormat("en", { numeric: "auto" })`.
- [ ] **Step 4:** Run both commands again. Expected: PASS.
- [ ] **Step 5:** `pnpm check`, then commit `feat(admin): manage friends' accounts on the server`.

---

### Task 3: The People page

**Files:**
- Create: `src/app/admin/people/{page.tsx,loading.tsx,actions.ts}`, `src/components/admin/people-manager.tsx`, `src/components/admin/login-details.tsx`, `e2e/people.spec.ts`, `e2e/support/people.ts`
- Modify: `src/components/admin/admin-nav.tsx`, `src/lib/routes.ts` (`admin.people: "/admin/people"`), `src/messages/en.ts`, `e2e/admin-access.spec.ts`

**Interfaces:**
- Consumes: everything Task 2 produces.
- Produces: actions `addPersonAction`, `resetPasswordAction`, `blockPersonAction`, `unblockPersonAction`, `deletePersonAction`; for e2e `addFriend(browser: Browser, name: string): Promise<Account>` in `e2e/support/people.ts`, which adds a friend through the page with `ADMIN_STATE` and a random `@example.com` address.

- [ ] **Step 1: Texts.** `messages.admin.people: "People"` for the link, and:

```ts
peoplePage: {
  title: "People",
  addHeading: "Add a friend",
  name: "Name",
  email: "Email",
  emailHint: "Only used to log in. The site never sends email.",
  add: "Add",
  detailsFor: "Login details for",
  password: "Password",
  shownOnce: "Shown only this once. Send it privately.",
  copy: "Copy login details",
  copied: "Copied.",
  copyFailed: "Could not copy. Select the password and copy it by hand.",
  listHeading: "Accounts",
  empty: "No friends yet.",
  lastActive: "Last active",
  neverActive: "Not logged in yet",
  devices: { one: "device", many: "devices" },
  shared: "Shared",
  sharedHint: "Several friends use this account. Give each their own, then delete it.",
  blocked: "Blocked",
  newPassword: "New password",
  confirmNewPassword: "Make a new password? The old one stops working and this person is logged out everywhere.",
  block: "Block",
  unblock: "Unblock",
  confirmDelete: "Delete this account and its history? This cannot be undone.",
},
```

- [ ] **Step 2: Write the failing e2e tests** in `e2e/people.spec.ts` with `test.use({ storageState: ADMIN_STATE })`. They run at all three widths; each adds its own friend and finds the row with `getByRole("listitem").filter({ hasText: email })`.
  - "adds a friend who can log in": the password in `getByTestId("new-password")` matches the pattern of Task 2; a new context logs in with it and lands on `/`; after a reload of the People page `new-password` has count 0 and the row reads "1 device".
  - "refuses an email that is taken": adding the same address in capitals shows `messages.admin.errors.email_taken`, and the first password still logs in.
  - "blocks and unblocks": with the friend logged in elsewhere, Block, then the friend's next `page.goto("/")` ends on `/login`, and logging in shows `messages.auth.invalid`; after Unblock the login works.
  - "asks before a new password and before deleting": a dismissed dialog changes nothing; an accepted Delete removes the row.
  - "a READER cannot add an account directly": the same method as "a READER cannot call an admin action directly" in `e2e/admin-comics.spec.ts`, against `/admin/people`. Expected: 403, and no such row.
  - "nothing scrolls sideways": `scrollWidth - innerWidth <= 0`.
  - Add `/admin/people` to `ADMIN_PATHS` in `e2e/admin-access.spec.ts`.
- [ ] **Step 3:** Run `pnpm e2e people admin-access`. Expected: the new tests FAIL (404).
- [ ] **Step 4: Implement.** The page calls `requireAdmin()`, then `listPeople(db)`, and passes labels made on the server and `env.APP_ORIGIN` to `PeopleManager`. Reuse `Panel`, `ActionError`, `EmptyState`, `Badge`, `countLabel` and the `useActionState` and `window.confirm` pattern of `taxonomy-manager.tsx`. Every action calls `revalidatePath(routes.admin.people)` when it worked. Buttons are disabled while pending, so a double tap cannot replace the password on screen. A shared account shows its badge, `sharedHint` and devices, but no "Last active". `LoginDetails` copies `"<site address>\nEmail: <email>\nPassword: <password>"`; when `navigator.clipboard` fails, it shows `copyFailed`. The nav link uses the `Users` icon, after Categories.
- [ ] **Step 5:** Run `pnpm e2e people admin-access`. Expected: PASS at w360, w768 and w1280.
- [ ] **Step 6:** `pnpm check`, then commit `feat(admin): add the People page`.

---

### Task 4: The Account page

**Files:**
- Create: `src/server/auth/change-password.ts`, `src/app/(site)/account/{page.tsx,actions.ts}`, `src/components/change-password-form.tsx`
- Modify: `src/lib/auth-schemas.ts`, `src/lib/routes.ts` (`account: "/account"`), `src/server/auth/rate-limit.ts`, `src/components/site-header.tsx`, `src/messages/en.ts`, `e2e/auth.spec.ts`, `e2e/terms.spec.ts`
- Test: `src/server/auth/change-password.db.test.ts`, `e2e/accounts.spec.ts` (new)

**Interfaces:**
- Consumes: `addFriend` (Task 3), `hashToken`, `createLoginLimiter`, `logoutAction`.
- Produces:

```ts
// auth-schemas.ts
export const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});
// rate-limit.ts
export const passwordLimiter: LoginLimiter; // LOGIN_LIMIT, keyed by user id
// change-password.ts
export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; error: "invalid" | "shared" | "wrong_password" | "rate_limited" };
export function changePassword(
  userId: string, currentToken: string, rawInput: unknown,
  deps?: { db: PrismaClient; limiter: LoginLimiter },
): Promise<ChangePasswordResult>;
```

- [ ] **Step 1: Write the failing tests** in `change-password.db.test.ts`:
  - The right current password: the new one verifies, the token used still gives a user, a second token gives `null`.
  - A wrong current password gives `wrong_password` and leaves the hash; the 6th try in a row gives `rate_limited`, also with the right password.
  - A new password of 11 characters gives `invalid`.
  - `shared: true` in the database gives `shared` and leaves the hash.
- [ ] **Step 2:** Run `pnpm test:db src/server/auth/change-password.db.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `changePassword`.** Read `shared` from the row, not from the caller. Update the hash and delete the other sessions (`tokenHash: { not: hashToken(currentToken) }`) in one transaction. Run the test again. Expected: PASS.
- [ ] **Step 4: Texts**

```ts
account: {
  title: "Account",
  changePassword: "Change password",
  currentPassword: "Current password",
  newPassword: "New password",
  hint: "12 characters or more. Saving logs out your other devices.",
  save: "Save",
  saving: "Saving",
  saved: "Password changed. Your other devices were logged out.",
  wrongPassword: "The current password is incorrect.",
  tooShort: "Use 12 characters or more.",
  shared: "Several friends use this account, so only the owner can change its password.",
},
```

  `rate_limited` reuses `messages.auth.rateLimited`. The third paragraph of `messages.terms` becomes: "The site stores your name, your email address and what you opened, so you can continue on another device. The owner's pages show when you were last active, not what you opened."

- [ ] **Step 5: Write the failing e2e tests**
  - `e2e/auth.spec.ts`: the logout test opens `/account` through the header link named `messages.account.title`, then presses "Log out" there.
  - `e2e/accounts.spec.ts`, "changing the password logs out the other devices": a friend from `addFriend`, logged in on two contexts, changes it on one. That one still opens `/`, the other ends on `/login`, the old password is refused and the new one works.
  - "the shared account cannot change its password": as the shared reader, `/account` shows `messages.account.shared` and no password field.
  - `e2e/terms.spec.ts`: the page shows `messages.terms.paragraphs[2]`.
- [ ] **Step 6: Implement the page, form and header.** `requireUser(routes.account)`; name, email, the form or the shared text, then the log-out form. The two inputs use `autoComplete="current-password"` and `"new-password"`. The header's log-out button becomes a link with the `CircleUserRound` icon and the same classes.
- [ ] **Step 7:** Run `pnpm e2e auth accounts terms home`. Expected: PASS.
- [ ] **Step 8:** `pnpm check`, then commit `feat(site): add the Account page and change-password form`.

---

### Task 5: Merging progress on the server

**Files:**
- Create: `src/lib/chapter-limits.ts`, `src/lib/progress-schemas.ts`, `src/server/progress/merge.ts`, `src/server/http/read-limited.ts`, `src/server/http/same-origin.ts`, `src/app/api/progress/route.ts`
- Modify: `src/lib/admin-schemas.ts`, `src/lib/routes.ts` (`progress: "/api/progress"`, `isApiPath`), `src/server/auth/require.ts`, `src/app/api/bunny-webhook/route.ts`, `src/proxy.ts`, `test/require-auth.test.ts`, `e2e/home.spec.ts`
- Test: `src/lib/progress-schemas.test.ts`, `src/server/progress/merge.db.test.ts`, `src/app/api/progress/route.test.ts`, `src/server/http/same-origin.test.ts`, `src/proxy.test.ts`

**Interfaces:**
- Produces:

```ts
// chapter-limits.ts, moved from admin-schemas.ts, which imports it
export const CHAPTER_NUMBER_MAX = 99999.99;
// progress-schemas.ts
export const progressEntryInput = z.object({
  slug, // from catalog-schemas.ts
  chapterNumber: z.number().min(0.01).max(CHAPTER_NUMBER_MAX),
  page: z.int().min(1).max(MAX_PAGES_PER_CHAPTER), // from image-limits.ts
  pageCount: z.int().min(1).max(MAX_PAGES_PER_CHAPTER).optional(),
  updatedAt: z.int().min(1), // milliseconds since epoch
});
export const progressSyncInput = z.object({
  accountId: z.string().min(1).max(64),
  entries: z.array(progressEntryInput).max(PROGRESS_MAX_ENTRIES), // 50
});
export type ProgressEntryInput = z.infer<typeof progressEntryInput>;
export type ServerProgressEntry = ProgressEntryInput & { titleName: string; type: TitleTypeValue };
export type ProgressSyncResponse = { entries: ServerProgressEntry[] };
// merge.ts
export function mergeUserProgress(
  userId: string, entries: ProgressEntryInput[], db: PrismaClient, now?: Date,
): Promise<ServerProgressEntry[]>;
// require.ts: like requireUser, but answers 401 through unauthorized()
export function requireApiUser(): Promise<SessionUser>;
// read-limited.ts: `readLimited` as it is in the webhook route, with the limit as a parameter
export function readLimited(request: Request, maxBytes: number): Promise<string | null>;
// same-origin.ts: true only when the Origin header equals APP_ORIGIN's origin
export function isSameOrigin(request: Request): boolean;
```

- [ ] **Step 1: Write the failing database tests** in `merge.db.test.ts`, with published titles made in the test:
  - A saved entry comes back with the same `updatedAt` to the millisecond, `chapterNumber` 10.5 as a number, and the title's current name and type.
  - An older entry does not replace a newer one, even when its page is higher; a newer one with a lower page does.
  - A time one day ahead of `now` is stored as `now`, and a save one minute later replaces it.
  - The same slug twice in one call: no error, the newest is stored (Review Focus 3).
  - Two calls at once through `Promise.all`, each with 50 titles in opposite order and different times: no error, and every row holds the newer time.
  - An unknown slug and a `DRAFT` title are left out of the answer and create no row.
  - After the title goes to `READY` the answer leaves it out; after `PUBLISHED` again it is back (Review Focus 4).
  - 60 viewed titles give the 50 newest, newest first. Another user's rows never appear.
- [ ] **Step 2: Write the failing route tests** in `route.test.ts`, mocking `mergeUserProgress` and `findSessionUser` the way `action.test.ts` does:

| Request | Answer |
|---|---|
| no `Origin` header, or another origin | 403 |
| content type is not `application/json` | 415 |
| no valid session | `unauthorized()` is thrown |
| body over 64 KB, with or without a declared length | 413 |
| not JSON, or not matching the schema | 400 |
| user is `shared` | 403 |
| `accountId` is not the session's user | 409 |
| valid | 200, `{ entries }`, `Cache-Control: private, no-store` |

  Every row but the last also asserts that `mergeUserProgress` was not called. In `proxy.test.ts`: `POST /api/progress` and `GET /api/recent-titles` without a cookie answer 401, and `/` still redirects. "The endpoint refuses bad input and logged-out visitors" in `e2e/home.spec.ts` expects 307 today and changes to 401.

- [ ] **Step 3:** Run `pnpm test` and `pnpm test:db src/server/progress`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement `mergeUserProgress`** in this order, without raw SQL:
  1. Keep the newest entry per slug, and cap its time at `now` before making a `Date`.
  2. Find the titles with `visibleTitle` and those slugs. Drop the rest.
  3. `createMany` with `skipDuplicates`, sorted by `titleId`, so two calls at once cannot deadlock.
  4. Read the user's rows for those titles. For each entry that is newer, `updateMany` with `viewedAt: { lt: entry time }` in the `where`: the database decides, not the value read before.
  5. Return the newest 50 with `title: visibleTitle`.
- [ ] **Step 5: Implement the rest.** The route checks in the order of the table. The webhook uses the moved `readLimited`; its tests stay unchanged. In the proxy, a missing cookie on an `isApiPath` gives an empty 401 instead of the login redirect. `recent-row.tsx` already treats any answer that is not OK as "failed". `GUARD` in `test/require-auth.test.ts` also accepts `requireApiUser(`.
- [ ] **Step 6:** Run both commands again. Expected: PASS, including the webhook tests.
- [ ] **Step 7:** `pnpm check` and `pnpm e2e home`, then commit `feat(progress): merge reading progress on the server`.

---

### Task 6: The browser keeps history per account and copies it

**Files:**
- Modify: `src/lib/reading-progress.ts`, `src/lib/reader-config.ts` (`READER_PROGRESS_SYNC_MS = 15_000`), `src/components/{recent-row,resume-button,save-viewed,video-details,album-details}.tsx`, `src/components/reader/reader.tsx`, `src/app/(site)/page.tsx`, `src/app/(site)/titles/[slug]/page.tsx`, `src/app/(reader)/titles/[slug]/chapters/[number]/page.tsx`, `src/app/admin/chapters/[id]/preview/page.tsx`
- Create: `src/lib/progress-sync.ts`, `src/components/use-progress-sync.ts`
- Test: `src/lib/reading-progress.test.ts`, `src/lib/progress-sync.test.ts`

**Interfaces:**
- Consumes: `routes.progress`, `progressEntryInput`, `ProgressSyncResponse` (Task 5).
- Produces. `account` is a user id, or `null` for the shared account, whose history stays in the browser:

```ts
// reading-progress.ts; PROGRESS_STORAGE_KEY ("os.progress.v1") stays
export const PROGRESS_CLAIMED_KEY = "os.progress.claimed.v1";
export function progressAccount(user: { id: string; shared: boolean }): string | null;
export function progressKey(account: string | null): string; // null: v1, else `os.progress.v2.${account}`
export function readProgressRaw(account: string | null): string | null;
export function readProgress(account: string | null): ProgressMap;
export function writeProgress(account: string | null, slug: string, entry: ProgressEntry): void;
export function claimOldProgress(account: string | null): void;
export function mergeProgress(a: ProgressMap, b: ProgressMap): ProgressMap; // newest per title
export function applyServerProgress(
  current: ProgressMap, sent: ProgressMap, server: ProgressMap,
): ProgressMap;
export function replaceProgress(account: string | null, next: ProgressMap): void;
// progress-sync.ts
export function toSyncEntries(all: ProgressMap): ProgressEntryInput[];
export function syncProgress(account: string | null, send?: typeof fetch): Promise<void>;
export function createSyncTimer(send: () => void, intervalMs: number): { saved(): void; flush(): void };
// use-progress-sync.ts
export function useProgressSync(account: string | null): void;
```

- [ ] **Step 1: Write the failing tests for storage**, with an in-memory `localStorage` and an `EventTarget` as `window` through `vi.stubGlobal`:
  - `progressKey(null)` is `"os.progress.v1"`; `progressKey("u1")` is `"os.progress.v2.u1"`.
  - Two accounts write the same slug; each reads back its own.
  - `claimOldProgress("u1")` with old history: `u1` has it, the old key is gone. A later `claimOldProgress("u2")` gets nothing, even when the shared account has written the old key again.
  - `writeProgress("u1", …)` as the very first call keeps the old history as well.
  - `claimOldProgress(null)` changes nothing.
  - When `setItem` throws, the old key is still there.
  - `applyServerProgress`: an entry not changed since sending takes the server's version, also when that one is older (a clock that was ahead); an entry changed meanwhile stays; a title only on the server is added; a title the server left out stays.
  - `subscribeProgress` calls back on a write in the same tab, and `replaceProgress` with equal content does not call back.
- [ ] **Step 2: Write the failing tests for copying**
  - `toSyncEntries` leaves out an entry with page 3.5 and one with the slug `"Bad Slug"`, and keeps the good ones beside them (Review Focus 1).
  - `syncProgress(null, send)` never calls `send`.
  - `syncProgress("u1", send)` posts `{ accountId: "u1", entries }` as JSON to `/api/progress` with `keepalive: true` and `redirect: "manual"`, then stores the merged answer.
  - A rejected `send`, a 401, a 409 and an answer that is not JSON each leave storage unchanged and do not throw.
  - `createSyncTimer` with fake timers: three `saved()` calls in 10 seconds give one send, at 15 seconds; `flush()` sends at once and cancels the timer; `flush()` with nothing saved sends nothing.
- [ ] **Step 3:** Run `pnpm test`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement both modules.** `claimOldProgress` does nothing once the marker is set; otherwise it writes the merged account history first, then the marker, and removes the old key last. `writeProgress` and `syncProgress` claim before anything else. Tell the same tab about changes with a custom event, as `writeWidth` does. In `syncProgress`, read the map again after the answer arrives, before merging.
- [ ] **Step 5: Wire the components.** Pages call `progressAccount(user)` on what `requireUser` or `requireAdmin` returns and pass `account` down. `RecentRow` and `ResumeButton` call `useProgressSync(account)`; `SaveViewed` calls `syncProgress` after its write. `Reader`:
  - `saved()` after each `writeProgress`.
  - On `visibilitychange` to hidden: write a pending save now, then `flush()`.
  - In the effect cleanup: `flush()` only. Do not measure the page there (see Global Constraints).
  - In preview mode none of this runs.
- [ ] **Step 6:** Run `pnpm check`, then `pnpm e2e home reader title catalog albums watch`. Expected: PASS without changes to those tests: their reader is the shared account and still uses the old key.
- [ ] **Step 7:** Commit `feat(progress): keep history per account and copy it to the server`.

---

### Task 7: Whole flows, documents and the final check

**Files:**
- Modify: `e2e/accounts.spec.ts`, `docs/deploy.md`, `docs/deploy-notes.md`, `PLAN.md`

- [ ] **Step 1: E2e tests** in `e2e/accounts.spec.ts`. Friends come from `addFriend`; each device is a new context. After reading, wait for a 200 from `/api/progress`.
  - "continues on another device": on A open `wind-knight` chapter 3, scroll to page 5, go back to the title page. On B, after login, "Recently viewed" shows Wind Knight with an address ending in `/chapters/3#page-5`, and its page offers "Continue chapter 3".
  - "two friends in one tab stay apart": friend 1 reads, logs out and friend 2 logs in, all in the same tab. Home shows no "Recently viewed", and no `/api/progress` request carries friend 1's id after the change (Review Focus 2).
  - "old history comes along": log in as the shared reader, read chapter 3, log out, log in as a friend. The row is there, and a second device shows it too.
  - "the shared account sends nothing": record requests while opening home and reading; none go to `/api/progress`. A direct `request.post` with the right `Origin` answers 403.
  - "reading works while the server does not answer": `page.route("**/api/progress", (r) => r.abort())`; the title page still offers "Continue chapter 3".
- [ ] **Step 2:** Run `pnpm e2e accounts`. Expected: PASS at all three widths. If a test fails, fix the code, not the test.
- [ ] **Step 3: Documents.**
  - `docs/deploy.md`: sections "Quick commands" and 6: the command makes the `ADMIN`; friends are added on the People page. New section "Moving friends to their own accounts" with the four steps of spec section 7, including the warning not to create friends' accounts before this deployment. Smoke tests: `PROD_READER_*` can be any `READER` that is not deleted.
  - `docs/deploy-notes.md`, in Vietnamese: the same in 6.7 and 7.8. No real domain, address or email: placeholders only.
  - `PLAN.md`: "First accounts" in Phase 3 points to the People page.
- [ ] **Step 4: Look at it.** Screenshots of `/admin/people` (empty, with new login details, with a blocked and a shared account) and `/account` at 360, 768 and 1280 px. Check: nothing cut off or scrolling sideways, buttons at least 40 px high, focus visible.
- [ ] **Step 5: Full check.** `pnpm check`, then `pnpm test:db`, then `pnpm e2e`, one after the other. Then a production build with the placeholder values from the `Dockerfile` and `NEXT_DIST_DIR=.next-e2e`; delete `.next-e2e` afterwards and restore `next-env.d.ts`. Expected: all pass; report any test marked "flaky".
- [ ] **Step 6:** Tick Phase 9 in `PLAN.md` with the real results and the date. Commit `docs: explain personal accounts and finish phase 9`. Stop, and wait for the owner. Merging, pushing and deploying are the owner's decision.

**Left for the owner after deploying:** add a friend from a phone, read on one device and continue on another, then follow "Moving friends to their own accounts".
