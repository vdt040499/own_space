# Bunny Stream setup

Needed for production, and for a live check from a development machine. Without it, `VIDEO_DRIVER=local` pretends to be the provider and keeps its state in `.dev-video/`.

Dashboard names below come from Bunny's documentation, read on 2026-12-22. The live check in section 7 was partly run from a development machine on 2026-12-23: upload with a network cut and a pause, automatic "Ready", playback in Chrome and token refusal passed. Steps 5 (phone) and 7 wait for a deployed site.

## 1. Create a library

**Delivery → Stream → Add Video Library** ([quickstart](https://bunny.net/docs/stream/quickstart.md)).

Regions: every enabled region keeps a copy of every video, **and a region cannot be removed once enabled** ([replication](https://bunny.net/docs/stream/replication.md)). The only Asian region is Singapore. Each extra region adds storage cost. For viewers in Vietnam, the default region plus Singapore is a reasonable start; Bunny's documents give no advice for Vietnam.

## 2. Keys

| Variable | Where to find it |
|---|---|
| `BUNNY_LIBRARY_ID` | the library → **API**: "Video library ID" |
| `BUNNY_API_KEY` | the library → **API**: "Api Key" |
| `BUNNY_WEBHOOK_SECRET` | the library's **Read-Only API key**, in the same section. Bunny signs webhooks with it ([webhooks](https://bunny.net/docs/stream/webhooks.md)) |
| `BUNNY_TOKEN_KEY` | the library → **Security**, card "Token authentication key" ([token authentication](https://bunny.net/docs/stream/token-authentication.md)). Its field is labelled "API key" but **it is not** the library's API key |

Use the library's keys, never the account API key. All four are server-only: never give them a `NEXT_PUBLIC_` name, and never commit them.

## 3. Encoding

The library → **Encoding** ([encoding](https://bunny.net/docs/stream/encoding.md)). **Set this before the first upload**: changes apply only to videos uploaded afterwards.

| Setting | Value | Why |
|---|---|---|
| Enabled resolutions | 360p, 480p, 720p | Enough for phones; each extra one adds storage |
| Early-Play | off | It exposes the original file to the public |
| MP4 fallback | on | Makes the files behind "Download video" and "Choose a second" for a cover. Adds storage. Off means neither is shown |
| Premium / JIT encoding | off | Billed per minute; standard encoding is free |
| Keep original files | on, if you may need to encode again | Needed to make MP4 files for a video later, and is stored and billed |

### Videos uploaded before MP4 fallback was on

MP4 files are made only while encoding, so these videos have no download button yet, and a cover can only be made from Bunny's own pictures ([MP4 downloads](https://bunny.net/docs/stream/mp4-downloads.md), read on 2026-12-26).

- **The original file was kept:** encode the video again with Bunny's [Reencode Video](https://bunny.net/docs/api-reference/stream/manage-videos/reencode-video.md) request. Try one video first and play it on the site meanwhile: Bunny does not say whether it stays playable. The site keeps showing it as published.
- **It was not kept:** Bunny answers `400` with `Original file is missing`. Unpublish the video, upload it again and publish it.

The site notices new MP4 files within 5 minutes.

## 4. Security

The library → **Security** ([security options](https://bunny.net/docs/stream/security-options.md)).

1. **Embed view token authentication**: on. The site signs every player URL; each one expires after 6 hours.
2. **Allowed domains**: your site's host with no scheme and no port, such as `videos.example.com`. The match is exact, so add `www.` separately if you use it. For Chromecast also add `*.gstatic.com`.
3. **Block Direct URL File Access**: on. It refuses requests without a matching referrer, so **fill Allowed domains first**: with an empty list, previews and thumbnails answer 403.

The site uses Bunny's thumbnail as the cover of a video that has none. It downloads the file with its own address as the referrer, so the site's host must be in Allowed domains. Leave **CDN token authentication** off: automatic covers do not support it.

`localhost` may be listed (see the live check). The player needs a browser that plays H.264: Chrome, Edge, Safari or a phone. The browser built into VS Code and Playwright's Chromium show "This video uses a codec that is not supported by your device".

## 5. Webhook

The library → **API** → "Webhook URL":

```text
https://<your domain>/api/bunny-webhook
```

Bunny cannot reach `localhost`. That is fine: the server also asks Bunny about unfinished videos every 60 seconds (`VIDEO_RECHECK_SECONDS`), and the admin page has "Refresh status".

## 6. Environment variables

```bash
VIDEO_DRIVER=bunny
BUNNY_LIBRARY_ID=
BUNNY_API_KEY=
BUNNY_WEBHOOK_SECRET=
BUNNY_TOKEN_KEY=
```

Restart the server after changing them. Production refuses to start unless `VIDEO_DRIVER=bunny` and all four are set.

## 7. Live check

Uses the real service, which Bunny may bill.

1. Put the values above in `.env`, then run `pnpm dev`.
2. For this check from your computer, add `localhost` to Allowed domains, with no port. Bunny compares the hostname of the page's Referer, so `localhost:3000` never matches and the player shows 403 (checked on 2026-12-23).
3. Log in as `ADMIN`, add a video title with a category, and upload a short clip you own.
4. Halfway through, turn the network off and on again. The upload should continue. Then press "Pause" and "Resume": it should continue too. Passed on 2026-12-23 with a 1-hour video: both continued from where they stopped. Use a file of a few hundred MB, since a small file is sent before you can press anything.

A paused or broken upload can be continued for 24 hours. After that the same file starts again from the beginning.
5. Wait for "Ready" without pressing anything, publish, and watch it on a phone.
6. Open the player URL with its `token` changed. It must be refused.
7. After deploying: check that a webhook arrives (the status changes well before 60 seconds), and that the player is refused on a domain not in the list.
8. Download a video with an account that may. Turn the network off and on halfway: the browser should be able to continue. Bunny does not promise this for MP4 files; if it cannot, the download starts again.
9. On the admin page of a video with an MP4 file, press "Choose from video", move the slider and save the frame as the cover. Try it on an iPhone too.
10. Restore the security settings and remove `localhost`.

## 8. Cost

From [Bunny's pricing page](https://bunny.net/docs/stream/pricing.md), 2026-12-22:

| Item | Price |
|---|---|
| Storage, default region | $0.01 per GB per month |
| Second region | +$0.01 per GB per month |
| Delivery, Asia and Oceania (Standard tier) | $0.03 per GB |
| Delivery, Europe and North America | $0.01 per GB |
| Standard encoding | free |
| Minimum | $1 per month |

Bunny also offers a 14-day trial ([FAQ](https://bunny.net/docs/faq.md)); whether it covers Stream is not stated. Watch usage in the dashboard: a shared link that spreads is what makes delivery cost grow.

## 9. Limits on cost

Bunny has no spending cap or threshold alert in its documents. What exists, read on 2026-12-23:

- **Prepaid balance** ([negative balance](https://bunny.net/docs/billing/negative-balance.md)). Usage is taken from the balance. When it runs out, charges continue and the balance goes negative; Bunny emails daily and disables the account if it is not topped up within 4 days (sooner for accounts under 30 days old). Disabled means every video goes offline; files are kept, and deleted after 60 days disabled. Low-balance warning emails also exist ([add funds](https://bunny.net/docs/billing/add-funds.md)); their threshold is not documented.
- **Auto-Recharge** ([auto-recharge](https://bunny.net/docs/billing/auto-recharge.md)) tops the balance up by itself, which removes this limit. The documents explain only how to turn it on. Leave it **off**: if it is on, look for the switch on **Account → Billing**.
- **Monthly bandwidth limit** ([network limits](https://bunny.net/docs/cdn/performance/network-limits.md)): a pull zone setting under **Limits**, in GB, where 0 means unlimited. "If the limit is reached, the zone will be disabled" until the next billing cycle. A Stream library has its own pull zone (its name is on the library's **API** page), but the documents do not say whether this setting applies to it. Open that pull zone in **Delivery → CDN** and check for **Limits**. If it is there, set it a few times above normal monthly use.

So the practical cap is: keep Auto-Recharge off and keep a small balance. The worst case is that balance plus about 4 days of use. Check **Stream → Statistics** weekly, as the risks table in `PLAN.md` says.
