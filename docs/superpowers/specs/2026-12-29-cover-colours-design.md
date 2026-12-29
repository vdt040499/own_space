# Colours from the cover (phase 19)

Status: approved by the owner on 2026-12-29.
Plan: `docs/superpowers/plans/2026-12-29-phase-19-cover-colours.md`.
Follows section 9 of `2026-12-29-lively-cinema-design.md`.

## 1. What and why

Pages take their colour from a blurred copy of the cover. The phone can only
draw it once the cover has arrived, and the blur mixes the colours into a brown
or grey haze. Cards stay empty and dark until their picture arrives.

In this phase the server reads three colours from each cover and stores them.
Pages and cards draw a gradient from them.

**Goals**
- The colour of a page is there with its first text, before any picture.
- The light looks like the cover, also when most of the cover is dark or white.
- Text on it is readable with every cover, by a rule and not by luck.

**Not in this work:** coloured buttons, links or text (amber stays the only
accent), the comic reader, the login page, colours for each photo of an album,
and choosing colours by hand.

## 2. What a sketch showed

Tried on 2026-12-29 with four drawn covers and six difficult ones, such as plain
white, black and white panels, and a small red logo on white.

| Way | Look | Result |
|---|---|---|
| Blur the cover (today) | Soft, but often a brown or grey haze | Replaced |
| The most frequent colour | Wrong for some: an orange sunrise gave dark blue, and the red logo was lost | Not chosen |
| **Three colours, one from each part of the cover** | Close to the cover and livelier than the blur | Chosen |
| A picture of 4 × 6 pixels | Close to the blur, but with visible bands, and its brightness is hard to limit | Not chosen |

**What it does not promise.** A test page with 24 covers was scrolled at phone
size and a quarter of the processor speed. Without blur, drawing took about half
the time (21 to 26 ms instead of 36 to 54 ms in total), and unpacking the
pictures about a quarter less. Scrolling was equally even in both: 95% of the
frames within 16.8 ms. So the gain is colour that is there at once and looks
better. Less work may help an older phone, but that is not measured.

## 3. Reading the colours

`src/server/images/read-colors.ts` gets a picture and returns three colours.

1. Shrink a copy to a few hundred pixels. Transparent parts count as the page
   background.
2. Cut it into three equal parts along its longer side: top, middle and bottom
   of a poster; left, middle and right of a video cover. A square counts as a
   poster.
3. Take the average of each part, in which strong colours count more than grey
   ones. This is what keeps the red logo on a white cover.

The colours are stored as they were measured. How bright they may be on a page
is decided when they are drawn (section 5), so the look can change later without
reading every cover again.

## 4. Storing them

`Title` gets two columns. The migration only adds them and changes no row.

| Column | Holds |
|---|---|
| `coverColors` | Three colours such as `#89433d`, or an empty list |
| `coverColorsKey` | The key of the picture they were read from, or null |

A database CHECK allows only "three colours and a key" or "none and no key".

**One rule keeps them right: colours count only while `coverColorsKey` is the key
of the cover the title shows now.** Eight places in the code write a cover, and
the cover of an album also changes when its photos are sorted, moved or deleted.
None of them has to clear the colours. Old ones simply stop counting, and a page
never shows the colours of another picture.

**One writer.** Only `src/server/jobs/cover-colors.ts` writes the two columns. It
finds the cover a title shows (`cardArt`, which knows about albums), reads the
picture from the bucket `imageBucket` names, and saves the colours with its key.

- It runs once a minute for every title whose colours are missing or old, one
  title at a time.
- After an admin action that can change a cover, it runs for that title at once.
- A picture that cannot be read is tried three times, then not again until the
  server restarts or the cover changes. The page works without colours.
- While storage cannot be reached, nothing counts as a try. The job stops and
  goes on a minute later.

**Covers that exist already** are done by the same job after the update. The
first design planned a command for this. It is not needed, so there is nothing
to run on the server.

## 5. Light from the colours

`src/lib/cover-light.ts` turns the stored colours into light for a page. It has
no other task and needs no database, so it can be tested with every colour.

- **Too dark:** raised to a lowest lightness, so a night scene still glows.
- **Too bright:** lowered until the light has a luminance of at most 0.10. The
  blur of a white cover reaches 0.26 today. At 0.10 the normal text has
  6 : 1 and the softer text (80%) 4.6 : 1, even without a shade.
- **Grey text** (`muted-foreground`) needs a darker ground. It may stand only
  where the shade of the page covers at least half of the light, which gives it
  5 : 1. The script in section 8 checks this.
- **Black and white covers** give grey light. The site does not invent a colour.
- **A title without a cover** uses the colours of its generated cover.
- **Colours not read yet:** the plain card colour, never an error.

The class `cover-light` in `src/app/globals.css` draws the gradient from three
CSS variables. The security policy already allows this. Nothing moves, so the
rules for motion stay as they are.

## 6. Where it shows

| Place | Today | New |
|---|---|---|
| Home banner, comic, video and album page | Blurred cover | Light behind the page, same size and same shade |
| A comic in a wide frame (home rows, Browse, admin home) | Second, blurred copy of its cover | Light behind the poster |
| Every card, while its picture loads | Dark box | Light in the colours of the cover |

`TitleBackdrop` and `FrameArt` keep their names and their place. The light of a
card is the background of the picture itself, in `TitleCover`, so the banner and
the photos on an album's card have it too.
After this phase no page blurs a cover.

## 7. Privacy

- Readers get colours only through the catalog queries, which return only
  published titles. A title marked "Only me" is never published, so neither it
  nor its colours reach a reader.
- The key a colour was read from stays on the server.
- The job logs title ids and numbers, no names.

## 8. Checks

**Automatic**
- Unit: colours of a white, black, grey, transparent, wide and two-coloured
  picture; light from a grid of all colours stays below the limit of section 5.
- Database: colours of a replaced cover do not count; an album follows its first
  photo, its chosen photo, an edit and a new order; a title made public gets
  colours again; a broken picture stops after three tries; a reader's queries
  never return an "Only me" title or a key.
- End to end: home, Browse, comic, video and album show the light and have no
  blur; a card shows it while its picture is held back.
- The existing tests pass.

**By a script:** `scripts/check-look.ts` runs again. It also gets a bright yellow
cover and the texts below the video player. Every text keeps at least 4.5 : 1,
and the frame times are not worse than in phase 18.

**By the owner, before the release:** home, a comic, a video and an album on
their own phone, with sample data as in phase 18.

## 9. Release

- A push to `main` updates the live site, so it needs the owner's OK. The update
  makes a database backup first, because there is a migration.
- For the first minutes pages have a plain background, until the job has read
  the covers.
- Going back to phase 18 needs no database change: the old code ignores the two
  columns.
- No new dependency and no new environment variable.

## 10. Risks

| Risk | Response |
|---|---|
| Real covers give dull or odd colours | The rules are in two small files; a change of the light needs no new reading |
| A gradient shows bands on a phone screen | Checked on the owner's phone; softer steps are a change of one CSS class |
| The job slows down the small server | One small picture at a time, and only for titles that need it |
| The owner prefers the old haze | `TitleBackdrop` and `FrameArt` are the only places that draw it |
