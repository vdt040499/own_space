# Deployment

One VPS runs everything with Docker Compose:

| Service | Does |
|---|---|
| `caddy` | HTTPS for the domain, with automatic Let's Encrypt certificates. It is the only service with ports open to the internet. |
| `app` | The Next.js server (`node server.js`), on port 3000 inside the Docker network. |
| `db` | PostgreSQL. It has no published port: only the other containers reach it. |
| `tools` | Runs one command and exits: migrations, accounts, backup upload. |

Images and videos are not on the VPS: they are in B2 and Bunny. Set those up first with [b2-setup.md](b2-setup.md) and [bunny-setup.md](bunny-setup.md).

In the commands below, `dc` stands for:

```bash
docker compose -f docker-compose.prod.yml
```

Run them in `/srv/own-space`.

What was done on the first deployment, the problems met and how to trace a fault are in [deploy-notes.md](deploy-notes.md) (in Vietnamese).

## Quick commands

For a server that is already set up. From your computer, log in with your SSH key:

```bash
ssh -i <path to private key> root@<VPS IP>
```

Then, on the VPS, in every new session:

```bash
cd /srv/own-space
dc() { docker compose -f docker-compose.prod.yml "$@"; }
```

**Create the owner's account, or change its password.** The command asks for the password of the site account: you choose it, 12 or more characters, and nothing shows while you type. Running it again with the same email changes the password.

```bash
dc run --rm tools pnpm user:upsert --role ADMIN --email <email> --name "<name>" --allow-production
```

Friends' accounts need no command: use **Admin > People** on the site to add a friend, make a new password, block or delete.

**Everything else:**

| Task | Command |
|---|---|
| Is it running? | `dc ps` |
| Follow the app's log | `dc logs -f app` |
| Restart the app | `dc restart app` |
| Apply a changed `.env` | `dc up -d` (some values need a new build, see section 5) |
| Back up now | `deploy/backup.sh` |
| Test a restore | `deploy/restore-check.sh` |
| Update the site | `deploy/update.sh` (section 8) |
| Go back to an earlier build | section 9 |

## 1. VPS and firewall

A Linux VPS (Debian or Ubuntu) with 2 GB of memory is a safe start: building the image on the VPS is the heaviest step. Pick a region close to Vietnam, such as Singapore. Leave its clock on UTC, the default.

1. Log in with an SSH key. In `/etc/ssh/sshd_config` set `PasswordAuthentication no` and `PermitRootLogin prohibit-password`, then `sudo systemctl reload ssh`. Before you close the session, check from a second terminal that you can still log in.
2. Open only ports 22, 80 and 443. With `ufw`:

   ```bash
   sudo ufw default deny incoming
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   sudo ufw enable
   ```

   Docker opens the ports a container publishes itself, outside `ufw`. So never add `ports:` to `db` or `app` in `docker-compose.prod.yml`.

## 2. Docker

Install Docker Engine and the Compose plugin from the [official guide for your distribution](https://docs.docker.com/engine/install/), using the apt repository. Then check:

```bash
docker compose version
```

## 3. DNS

Add an **A** record for the domain, pointing to the VPS's IP address. If the DNS is at Cloudflare, set it to **DNS only** (grey cloud):

- Caddy must answer Let's Encrypt itself to get the certificate.
- The rate limit counts requests per client IP, taken from the address Caddy sees. Behind a proxy every reader would share the proxy's few addresses.

Do **not** add an AAAA (IPv6) record. Docker does not pass IPv6 client addresses through by default, so every IPv6 reader would reach the app with the same address and share one rate limit: one wrong password could lock all of them out of login.

Wait until `dig +short <domain>` shows the VPS's IP before step 5.

## 4. Files

```text
/srv/own-space            the repository (git clone)
/srv/own-space/.env       production settings, mode 600, never committed
/srv/own-space/backups    database dumps, made by deploy/backup.sh
```

1. Clone the repository into `/srv/own-space`. For a private GitHub repository, use a read-only [deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys).
2. Copy `.env.production.example` to `.env`, fill in every value, then:

   ```bash
   chmod 600 .env
   ```

   The comments in the file say what each value is. `DATABASE_URL` uses `db` as the host. Make `POSTGRES_PASSWORD` with `openssl rand -hex 32`: it goes inside `DATABASE_URL`, where a `/`, `+` or `=` from base64 would break the URL. Make `SESSION_SECRET` with `openssl rand -base64 48`.
3. Set `APP_IMAGE_TAG` to the current commit, so that every build has its own tag to roll back to:

   ```bash
   sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$(git rev-parse --short HEAD)/" .env
   ```

## 5. First start

```bash
dc build app tools
dc up -d db
dc run --rm tools pnpm exec prisma migrate deploy
dc up -d
```

`APP_ORIGIN`, `NEXT_PUBLIC_CDN_URL` and `B2_ENDPOINT` are built into the image (the security headers and image URLs use them). After changing one of them, build again.

Check:

```bash
dc ps                              # app shows "healthy"
curl -s https://<domain>/health    # {"status":"ok"}
```

The first HTTPS request can be slow while Caddy gets the certificate.

## 6. First accounts

There is no default account. Create the owner's. The password is asked for with a hidden prompt and needs 12 or more characters:

```bash
dc run --rm tools pnpm user:upsert --role ADMIN --email <owner email> --name <name> --allow-production
```

Running it again with the same email changes the password. This is also the way back in if the owner forgets it.

Then log in, open **Admin > People** and add one account per friend. The site makes the password and shows it once; **Copy login details** copies the address, email and password as one message.

A new account can look but not download. **Allow downloads** on the People page lets that friend download photos, albums and videos; **Stop downloads** takes it back at once. The owner's account always can. Videos need one setting at Bunny first ([bunny-setup.md](bunny-setup.md) section 3).

### Moving friends to their own accounts

Only for a site that already had one shared `READER` account before personal accounts (Phase 9).

1. Deploy as usual (section 8). Nobody is logged out. The migration marks every `READER` account that exists at that moment as shared: its history stays in each browser and is never copied to the server. So **do not create friends' accounts before this deployment**, or they are marked as shared too.
2. Add one account per friend on the People page and send each friend their login details privately.
3. Each friend logs out and logs in with their own account, on every device they use. The history on that device comes along.
4. When the shared account shows `0 devices` on the People page, or after a date you choose, delete it there.

## 7. Backups

`deploy/backup.sh` dumps the database, uploads the dump to the private backup bucket ([b2-setup.md](b2-setup.md) section 8), and keeps the last 7 days of dumps on the VPS.

1. Run it once by hand: `deploy/backup.sh`. It ends with a line containing `"event":"backup.done"`.
2. Check that the restore works: `deploy/restore-check.sh`. It refuses a newest dump older than 26 hours, since that means the nightly backup stopped. It prints the row counts of the live and the restored database and ends with `Restore check passed`. Any table marked `DIFFERENT` means the backup is not good.
3. Run it every night at 03:00 Vietnam time, which is 20:00 UTC. `crontab -e`, then add:

   ```text
   0 20 * * * /srv/own-space/deploy/backup.sh >> /srv/own-space/backups/backup.log 2>&1
   ```

   The time is in the VPS's clock (UTC), because not every `cron` understands a time zone line.

Run `deploy/restore-check.sh` again each month, right after a backup.

**To restore for real**, after losing data or a failed update: restore a dump (from `backups/`, or downloaded from the backup bucket) into a new database, then swap the names. Restoring over a database with newer tables leaves those behind, and the next update stops at them.

```bash
dc stop app
dc exec -T db sh -c 'createdb -U "$POSTGRES_USER" restored'
dc exec -T db sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d restored' < backups/<file>.dump
dc exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "ALTER DATABASE \"$POSTGRES_DB\" RENAME TO before_restore" -c "ALTER DATABASE restored RENAME TO \"$POSTGRES_DB\""'
dc start app
```

Go on only when a command shows no error. Nothing is deleted: the old data stays in the database `before_restore`. To go back to an earlier build as well, set its tag first (section 9).

## 8. Updating

Pushing to GitHub does not change the live site. After the change is merged into `main`, run on the VPS:

```bash
cd /srv/own-space
deploy/update.sh
```

It pulls `main`, backs up the database when there are new migrations, builds, migrates, switches to the new images and checks `/health`. If the build or a migration fails, the old site keeps running. It does nothing when only documents or the scripts in `deploy/` changed. After changing `APP_ORIGIN`, `NEXT_PUBLIC_CDN_URL` or `B2_ENDPOINT` in `.env`, run `deploy/update.sh --rebuild`.

The same steps by hand, without the backup:

```bash
git pull
sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$(git rev-parse --short HEAD)/" .env
dc build app tools
dc run --rm tools pnpm exec prisma migrate deploy
dc up -d
```

The migrations run before the new app starts, so the new code never runs on the old schema. The old app keeps running during the build.

## 9. Rollback

Every build keeps its image, tagged with its commit:

```bash
docker image ls own-space-app
```

Set `APP_IMAGE_TAG` in `.env` to the previous tag, then `dc up -d app`. No build is needed.

Migrations are not rolled back. If the failed update changed the database, restore the last backup made before it (section 7). Remove old images now and then with `docker image prune`.

## 10. Logs

```bash
dc logs -f app                          # the app, one JSON object per line
dc logs app | grep '"level":"error"'    # only errors
dc logs -f caddy                        # requests, as JSON
```

Docker keeps 5 files of 10 MB for each service, then drops the oldest.

When you delete something, its files on B2 and Bunny go too. A file that could not be deleted is tried again until it is gone, and the log has a line `deletion.failed` for each try. If the admin home keeps saying that deleted files are still in storage, check the B2 and Bunny keys in `.env`:

```bash
dc logs app | grep deletion.failed | tail -5
```

## 11. After the first deployment

Do these in order. They need the live site.

1. **B2 CORS**: run the CORS script from [b2-setup.md](b2-setup.md) section 3 with the production origin, keeping the local one only while you still test from your computer.
2. **Bunny Allowed domains**: add the domain ([bunny-setup.md](bunny-setup.md) section 4).
3. **Bunny webhook**: set the Webhook URL to `https://<domain>/api/bunny-webhook` (section 5).
4. **Chapter upload**: as `ADMIN`, upload a 3-page chapter you own and publish it. This is the first real upload to B2 from the live domain: a CORS or CSP error shows here, in the browser console.
5. **Bunny live check**, [bunny-setup.md](bunny-setup.md) section 7:
   - Upload a short video you own and publish it. The status must change well before 60 seconds: that shows the webhook arrives.
   - Open the player on a domain that is not in Allowed domains. It must be refused.
   - Watch a video and read a chapter on your phone.
   - Remove `localhost` from Allowed domains.
6. **Smoke tests**, from your computer, with the real accounts:

   ```bash
   PROD_URL=https://<domain> \
   PROD_READER_EMAIL=... PROD_READER_PASSWORD=... \
   PROD_ADMIN_EMAIL=... PROD_ADMIN_PASSWORD=... \
   pnpm e2e:prod
   ```

   `PROD_READER_*` can be any `READER` account that is not blocked or deleted, for example one you add for this on the People page.

   They only read: they log in, open pages and check headers, and upload nothing. They need at least one published comic with a chapter and one published video, which steps 4 and 5 give.
7. **Backups**: section 7 of this guide, including `deploy/restore-check.sh`.
8. **Caps**: B2 caps and Bunny limits ([b2-setup.md](b2-setup.md) section 9, [bunny-setup.md](bunny-setup.md) section 9). Album downloads read from B2 directly, so many of them count toward its download cap.
