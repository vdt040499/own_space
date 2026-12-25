# Personal accounts

Status: approved by the owner on 2026-12-25, with the four calls in section 11.

## 1. What and why

Today all friends log in with one shared `READER` account, and reading progress
lives only in each browser. Two things follow: a friend who changes phones
starts again from page 1, and the owner cannot remove one person without
changing the password for everybody.

**Goals**
- Each friend has their own login.
- A friend continues on any device where they left off on another.
- The owner adds, blocks or removes one friend from a phone, without the server
  command line.
- Friends who use the shared account today keep the history in their browser.

**Not in this phase:** sign-up by visitors, email from the site (so no "forgot
password" link), login with Google, more than one admin, hearts and comments, the
position inside a video, clearing the history, per-person access to titles,
changing a friend's name or email (delete the account and add it again).

Hearts and comments are the likely next phase. They need to know who is who,
which this phase provides.

## 2. Approaches

**How a friend gets a login**

| Approach | Trade-off | Result |
|---|---|---|
| A. The owner adds the friend on an admin page, and the site makes a random password | One step for the owner. The password travels through a chat, so the friend can change it afterwards | Proposed |
| B. The owner sends an invite link and the friend picks a password | The owner never sees a password, but it needs invite tokens, expiry and one more public page | Not proposed: more to build and guard for a few friends |
| C. Only the existing `pnpm user:upsert` command | Nothing to build, but every change needs SSH and a computer | Not proposed; the command stays for the `ADMIN` account |

**Where progress lives**

| Approach | Trade-off | Result |
|---|---|---|
| A. In the browser, copied to the server in the background | Pages keep working as they do now, also on a bad connection. Two copies must be merged | Proposed |
| B. Only on the server | One copy, but every page that shows progress waits for the database, and a lost connection loses the position | Not proposed |
| C. Only in the browser, as today | Nothing to build, but a new phone starts from zero | Not proposed: misses the main goal |

## 3. What friends see

- **Login page:** unchanged. The email is only a login name; the site never sends
  mail to it.
- **Header:** a person icon that opens the Account page replaces the log-out icon.
- **Account page** (`/account`), for friends and for the owner:

```text
Account
Minh
minh@example.com

Change password
  Current password   [                ]
  New password       [                ]   12 characters or more
  [Save]             Logs out your other devices.

[Log out]
```

- **"Recently viewed" and "Continue chapter N":** look the same, but now follow the
  account. On a new device they appear a moment after the page, once the server
  has answered.
- **Terms page:** it says today that no personal data is collected and that progress
  stays in the browser. That stops being true, so the paragraph becomes: "The site
  stores your name, your email address and what you opened, so you can continue on
  another device. The owner's pages show when you were last active, not what you
  opened."

## 4. What the owner sees

A new admin page, **People** (`/admin/people`):

```text
People

Add a friend
  Name [            ]   Email [                    ]   [Add]

  Login details for Minh                 [Copy login details]
  Password: kq7m-x2rd-9tfw-h4pn
  Shown only this once. Send it to Minh privately.

Minh      minh@example.com
          Last active today · 2 devices
          [New password]  [Block]  [Delete]

Lan       lan@example.com                                Blocked
          Last active 3 weeks ago
          [New password]  [Unblock]  [Delete]

Friends   friends@example.com                            Shared
          3 devices
          [New password]  [Block]  [Delete]
```

- **Add:** the site makes the password. "Copy login details" copies the site
  address, email and password as one message for a chat.
- **New password:** for a friend who forgot theirs. Logs them out everywhere, and
  ends the wait after too many wrong passwords.
- **Block:** the friend is logged out at once and cannot log in. Their history is
  kept, and Unblock restores the access.
- **Delete:** asks first, then removes the account and its history for good. Copies
  in the nightly backups expire after about a month.
- **Last active** is the newer of the last saved view and the newest login that is
  still valid. **Devices** counts the valid logins; many devices on one personal
  account suggest that it is being passed around.
- The page manages `READER` accounts only. It cannot create, change, block or delete
  an `ADMIN`, so the owner cannot lock themself out.

## 5. Data

| Change | Fields |
|---|---|
| `User`, new fields | `blockedAt` (empty means active), `shared` (default false) |
| `Progress`, new table | userId, titleId, chapterNumber, page, pageCount, viewedAt; one row per user and title |

- `Progress` holds what the browser's entry holds, except the name and type, which
  come from the title.
- Rows point at the title's id, not its slug, so progress survives a renamed slug.
- Deleting a user or a title deletes its progress rows.
- The migration only adds things, and marks every existing `READER` as `shared`.

## 6. How progress is copied

One route, `POST /api/progress`. The browser sends entries, the server keeps the
newer version of each title and answers with the newest 50.

- **When:** opening the home page, a comic, a video or an album, or coming back to
  its open tab; at most every 15 seconds while reading; when leaving a chapter; when the browser tab goes to the
  background.
- **Newest wins**, per title, not the furthest page, because reading again from the
  start is normal. The database does the comparison, so two devices that save at
  the same moment cannot undo each other. A time in the future counts as "now", so
  a phone with a wrong clock cannot block later saves.
- **The address follows the reader:** `#page-N` changes to the page reached, so a
  reload or Back does not save an old place as the newest.
- **On failure** nothing is shown. The browser's copy keeps working, and the entries
  go with the next successful request.
- **Per account in the browser:** history is stored under a key that contains the
  account's id. Two friends on one tablet do not see each other's rows.
- **Old history:** the first personal account that logs in on a browser takes over
  the history that browser already has, once.
- **Drafts:** an entry for an unknown or unpublished title is ignored without an
  error, so the route does not reveal which drafts exist.

## 7. The shared account

It must not be copied to the server: several friends use it, and their histories
would mix. So an account marked `shared` behaves exactly as today:

- Progress stays in the browser. The route refuses it on the server, not only in
  the page.
- No password form on the Account page, because one friend would lock out all the
  others. The server refuses that too.

**Moving over**
1. Deploy, including `prisma migrate deploy`. Nobody is logged out.
2. Add one account per friend on the People page and send the details. Do not create
   them before this deployment, or the migration marks them as shared.
3. Each friend logs out and logs in with their own account, on every device they
   use. Their history there comes along.
4. When the shared account shows no more devices, or after a date the owner picks,
   delete it.

## 8. Security

- Every People action uses the existing `adminAction` wrapper: `ADMIN` check first,
  then a Zod schema. Changing a password and saving progress check the session and
  a schema the same way.
- Generated passwords are random (80 bits), stored only as a hash, never logged and
  shown once.
- **Block works at once:** every request already looks up the session, and that lookup
  will also refuse a blocked user. A blocked friend sees the same message as for a
  wrong password.
- Changing a password asks for the current one, limits wrong tries per account, and
  logs out the other devices.
- `POST /api/progress` accepts only JSON from the site's own origin. Server actions
  have a check of their own; a plain route does not.
- The request names the account the page was opened with. If someone else has logged
  in since, in another tab, the server refuses it, so one friend's history cannot
  land in another's account.
- An ended session gets a 401 from the route, not a redirect to the login page.
- `pnpm user:upsert` clears `blockedAt`, so it always leaves an account that can log
  in. It never changes `shared`: a new password for the shared account must not
  start copying its history. The command stays the way back in if the owner forgets
  the `ADMIN` password.

No new dependency.

## 9. Tests

- **Unit:** merging two histories, the per-account key, taking over old history once.
- **Database:** newest wins with two saves at once, a time in the future, drafts
  ignored, blocking ends a session, `ADMIN` accounts are out of reach.
- **E2e:** the owner adds a friend; the friend reads on one device and continues on
  another; two accounts in one browser stay apart; a shared account sends nothing;
  a `READER` gets 403 on every People action.
- The existing reader tests run in parallel on one account and would overwrite each
  other's progress. Their account becomes a `shared` one, and each new test makes
  its own account.

## 10. Rules and documents this changes

- `CLAUDE.md`, Security rules, the line about two accounts becomes: "There is one
  `ADMIN` (the owner) and one `READER` account per friend. The `ADMIN` account is
  created by a command, `READER` accounts on the admin People page. There is no
  default password: generated ones are random and shown once."
- `PLAN.md`: the access line in the scope, "member accounts" and "server-side
  history" in the "Not in version 1" list, the data model, the risk about the shared
  login, and a new Phase 9.
- `docs/superpowers/specs/2026-12-22-comic-video-site-design.md`, section 3: a note
  that this document replaces the shared account.
- `docs/deploy.md` and `docs/deploy-notes.md`: creating accounts, and the steps of
  section 7. The smoke test against the live site needs a `READER` login that still
  exists after the shared account is deleted.

**Phase 9 is done when** a friend's account added from a phone reads a chapter on
one device and continues on another, blocking it ends access on the next request,
and all tests pass.

## 11. Calls made here, confirmed by the owner

1. The owner sees when a friend was last active, not what they opened.
2. The site makes the first password, and changing it is offered, not forced.
3. The log-out button moves from the header to the Account page.
4. The shared account is deleted once everybody has moved.
