# Automatic cover for videos

Status: approved 2026-12-24.

## 1. Goal

A video without a cover gets one from the thumbnail Bunny makes. A cover the
admin picked is never replaced.

Not included: choosing among several frames, and cropping vertical videos (the
16:9 card shows their middle part).

## 2. Behavior

| Case | Result |
|---|---|
| The video becomes `READY` and the title has no cover | The thumbnail becomes the cover |
| The admin picks a cover later | It replaces the automatic one, whose file is deleted |
| The admin uploads another video file | The automatic cover is removed and made again from the new video. A picked cover stays |
| A `READY` video has no cover (made before this feature, or an earlier failure) | The periodic check makes it, at most 3 tries per video until the server restarts |
| The thumbnail cannot be fetched or converted | Logged as `video.cover_failed`. The video's status is not affected |

## 3. How it works

- `VideoService.thumbnail(videoId)` returns the image bytes, or `null` when
  there is none. For Bunny it reads `thumbnailUrl` from "Get Video", then
  downloads it with the site as `Referer`: with "Block Direct URL File Access"
  on, Bunny answers 403 without an allowed one (checked on the live library on
  2026-12-24). The API key is not sent to the CDN.
- `src/server/jobs/video-cover.ts` converts it with `convertCover` and stores it
  in the public bucket like any cover, so the browser never loads from Bunny's
  CDN and the CSP does not change.
- An automatic cover's key is `covers/<title>/auto-<uuid>.webp`. The prefix is
  the only record of where it came from, so there is no migration.
- The key is saved only while the title still has no cover and the same video.
  If the admin picked one meanwhile, the new file is deleted.

## 4. Limits

CDN token authentication on Bunny's pull zone is off today. If it is turned on,
thumbnails need a signed URL and automatic covers stop; videos keep working.
