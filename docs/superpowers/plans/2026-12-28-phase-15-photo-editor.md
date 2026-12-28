# Phase 15: Photo Editor Implementation Plan

> **For agentic workers:** the owner asked for this plan to be carried out right
> away in the same session (superpowers:executing-plans).

**Goal:** Crop, turn, straighten, colour and sharpen album photos in admin, and undo it at any time.

**Architecture:** `Photo` keeps the unedited large file and the edit's settings. Pure code in `src/lib` does the geometry and the colours for both the canvas preview and the server, where `sharp` decodes, turns and encodes.

**Tech stack:** what is there already: Next.js, Prisma, `sharp`, Zod, canvas. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-28-photo-editor-design.md`

## Global constraints

- Rules of `CLAUDE.md`: Zod for all input, ADMIN check on the server, texts in `src/messages/en.ts`, files deleted only through `deletions.ts`.
- No inline styles: the crop frame is an SVG with percentages.
- The unedited file is always in the private bucket.

## Review focus

1. Mirror, then turn, with a crop set: the same part of the picture stays selected.
2. A published photo cropped to hide something: the old public file is deleted, and the unedited one is not public.
3. The same photo saved from two tabs: the second is refused and leaves no files.
4. A transparent picture: transparency stays, colours change.
5. Closing the dialog with unsaved changes asks first.

## Files

| File | Job |
|---|---|
| `prisma/schema.prisma`, one migration | The two columns |
| `src/lib/photo-edit.ts` | Settings, schema, filters, crop and straightening arithmetic |
| `src/lib/photo-tone.ts` | The colour code |
| `src/server/images/convert.ts` | Share opening, cropping and encoding |
| `src/server/images/edit-photo.ts` | Renders an edit |
| `src/server/admin/photo-edits.ts` | Saves an edit, reads the source |
| `src/server/admin/photos.ts`, `titles.ts`, `src/server/storage/keys.ts` | The unedited file's key and deletion |
| `src/app/admin/photos/[id]/source/route.ts` | The picture for the canvas |
| `src/app/admin/albums/actions.ts` | `editPhotoAction` |
| `src/components/admin/photo-editor.tsx`, `crop-frame.tsx`, `photo-preview.tsx` | The dialog |
| `src/components/admin/photo-review.tsx`, `photo-manager.tsx`, `photos-section.tsx` | The Edit button |
| `src/messages/en.ts`, `src/lib/routes.ts`, `src/lib/action-result.ts`, `src/lib/admin-schemas.ts` | Texts, address, error, input |

## Tasks

### Task 1: Settings and arithmetic
- [ ] Tests, then `src/lib/photo-edit.ts`: `PhotoEdit`, `NO_EDIT`, `photoEditSchema`, `parsePhotoEdit`, `isUnedited`, `FILTERS`, `turnRight`, `turnLeft`, `mirror`, `moveCrop`, `resizeCrop`, `fitCrop`, `straightenScale`
- [ ] Commit

### Task 2: Colours
- [ ] Tests, then `src/lib/photo-tone.ts`: `applyTone(picture, tone, { edge, scale })`
- [ ] Commit

### Task 3: Rendering on the server
- [ ] Tests, then `renderEdit(input, edit)` in `src/server/images/edit-photo.ts`
- [ ] Commit

### Task 4: Saving
- [ ] Migration, keys, deletion of the unedited file
- [ ] Database tests, then `editPhoto` and `photoSource`
- [ ] Commit

### Task 5: The dialog
- [ ] Source route, action, texts, editor components, Edit button
- [ ] e2e tests, and a look at 360, 768 and 1280 px
- [ ] Commit

### Task 6: Finish
- [ ] `pnpm check`, `pnpm test:db`, album e2e tests, production build
- [ ] `PLAN.md`, `docs/b2-setup.md`
- [ ] Commit
