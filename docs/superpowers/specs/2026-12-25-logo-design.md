# Logo and favicon

Chosen by the owner on 2026-12-25 from seven sketches (sketch A).

**Why:** the site had no logo, only its name in text, and the browser tab showed
the default Next.js icon.

**The mark:** a comic page with three panels on a dark rounded tile. The last panel
is a play button, so it stands for comics and videos. It uses the theme's own
colours: `secondary` for the tile, `foreground` for the panels, `primary` for play.

**Approaches**

| Sketch | Trade-off |
|---|---|
| **A. Comic panels and play button (chosen)** | Says what is on the site; the panels are small at 16 px |
| B. A letter O with light inside | Clearest when small, says nothing about the content |
| D. Speech bubble with play button | Clear when small, looks like a chat app |
| C, E, F, G. Door, planet, O and S, house | Read as something else, or too detailed when small |

**Where it shows:** beside the name in the site header, on the login page and in the
admin menu; as the browser tab icon (SVG, and ICO for older browsers); as the home
screen icon on iPhone and Android.

**Decisions made while building**
- The shapes live in one file, `src/lib/logo.ts`. `pnpm icons` draws every icon file
  from it with the colours of `globals.css`. A test fails when `icon.svg` is out of date.
- The home screen icons fill the whole square, because the phone rounds them itself.
- The web manifest uses `display: "browser"`: a home screen icon opens the site in the
  normal browser, where the friend is already logged in and has a Back button.
- No new dependency; `sharp` is already used for the pages.

**Not included:** an installable app, a sharing image, a light theme.
