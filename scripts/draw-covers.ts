/**
 * Draws original cover pictures for the sample titles, so that a design can be
 * judged with pictures. Only for a database whose name ends in `_test`.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { PrismaClient } from "../src/generated/prisma/client";
import { readCoverColors } from "../src/server/images/read-colors";

type Sky = [
  top: string,
  middle: string,
  low: string,
  sun: string,
  land: string,
];
const SKIES: Record<string, Sky> = {
  dusk: ["#1b1440", "#a1375a", "#ffb067", "#ffe9b8", "#1a0f26"],
  night: ["#050b22", "#12305f", "#3f7f9f", "#f4f1d8", "#040a18"],
  dawn: ["#23506b", "#e58a6b", "#ffdca3", "#fff6da", "#142a38"],
  ember: ["#2a0a12", "#b3321f", "#ff9d3c", "#ffe2a0", "#1b0709"],
  forest: ["#0c2b2a", "#2e7a5c", "#d9d98a", "#fffbd6", "#07191a"],
  violet: ["#10132e", "#4a3f8f", "#e88fa8", "#ffe6da", "#0d0c20"],
};

/** A repeatable random number, so a picture is the same on every run. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** What stands in front, drawn in a box 100 wide with its feet at y = 0. */
const MOTIFS: Record<string, (light: string) => string> = {
  lighthouse: (l) =>
    `<path d="M50-150 L460-215 L460-105Z M50-150 L-360-215 L-360-105Z" fill="${l}" opacity=".28"/><path d="M34 0 L41-140 H59 L66 0Z M37-140 H63 V-146 H37Z M42-146 H58 V-162 H42Z M40-162 L50-176 L60-162Z"/><rect x="44" y="-160" width="12" height="13" fill="${l}"/>`,
  street: (l) =>
    [0, 1, 2, 3, 4]
      .map(
        (i) =>
          `<path d="M${i * 30 - 30} 0 V${-70 - (i % 3) * 26} l15-14 l15 14 V0Z"/><rect x="${i * 30 - 20}" y="${-50 - (i % 3) * 20}" width="9" height="13" rx="4" fill="${l}"/><circle cx="${i * 34 - 26}" cy="${-128 + Math.abs(i - 2) * -9}" r="6" fill="${l}"/>`,
      )
      .join(""),
  cat: (l) =>
    `<path d="M-30 0 V-78 L50-126 L130-78 V0Z"/><rect x="2" y="-62" width="42" height="34" rx="3" fill="${l}"/><rect x="60" y="-62" width="42" height="34" rx="3" fill="${l}"/><path d="M66-28 q0-24 12-26 l-1-9 6 5 h6 l6-5 -1 9 q9 6 7 26Z"/>`,
  mill: (l) =>
    `<path d="M32 0 L40-96 H60 L68 0Z M36-96 Q50-118 64-96Z"/><g stroke-width="5" stroke="currentColor"><path d="M50-100 L118-158 M50-100 L-18-42 M50-100 L108-32 M50-100 L-8-168"/></g><circle cx="50" cy="-100" r="6" fill="${l}"/>`,
  robot: (l) =>
    `<path d="M88 0 q-7-52 4-84 h10 q-3 40 8 84Z"/><ellipse cx="98" cy="-104" rx="62" ry="40"/><circle cx="70" cy="-92" r="7" fill="${l}"/><circle cx="122" cy="-98" r="7" fill="${l}"/><rect x="0" y="-46" width="34" height="32" rx="6"/><rect x="5" y="-74" width="24" height="22" rx="6"/><circle cx="12" cy="-63" r="3.4" fill="${l}"/><circle cx="22" cy="-63" r="3.4" fill="${l}"/><path d="M6-14 V0 H14 V-14Z M20-14 V0 H28 V-14Z M16-74 V-84 H18 V-74Z"/>`,
  boats: (l) =>
    `<path d="M-50-8 q40 20 86 0 l-8 18 h-68Z M-8-12 V-104 L30-20Z M-14-18 V-90 L-40-22Z M70 2 q34 16 72 0 l-7 15 h-57Z M104-2 V-74 L134-6Z"/><circle cx="-8" cy="-108" r="4" fill="${l}"/>`,
  city: (l) =>
    [44, 92, 128, 70, 150, 84, 112, 58]
      .map(
        (h, i) =>
          `<rect x="${i * 24 - 46}" y="${-h}" width="21" height="${h}"/><rect x="${i * 24 - 40}" y="${-h + 12}" width="4" height="6" fill="${l}"/><rect x="${i * 24 - 32}" y="${-h + 28}" width="4" height="6" fill="${l}"/>`,
      )
      .join(""),
  pines: (l) =>
    [-44, -8, 40, 86, 126]
      .map((x, i) => {
        const h = 90 + ((i * 37) % 60);
        return `<path d="M${x} 0 l16-${h * 0.42} h-8 l14-${h * 0.34} h-7 l12-${h * 0.3} 12 ${h * 0.3} h-7 l14 ${h * 0.34} h-8 l16 ${h * 0.42}Z"/>`;
      })
      .join("") + `<circle cx="20" cy="-8" r="6" fill="${l}"/>`,
};

const ART: Record<string, [sky: keyof typeof SKIES, motif: string]> = {
  "the-last-lighthouse-keeper": ["dusk", "lighthouse"],
  "lantern-street": ["violet", "street"],
  "midnight-bakery-cat": ["night", "cat"],
  "wind-knight": ["dawn", "mill"],
  "summer-in-highland-town": ["forest", "pines"],
  "little-robot-and-the-mango-tree": ["ember", "robot"],
  "tales-from-the-fishing-village": ["dawn", "boats"],
  "city-inside-the-mirror": ["violet", "city"],
};
const REST: [keyof typeof SKIES, string][] = [
  ["night", "boats"],
  ["ember", "city"],
  ["dusk", "street"],
  ["forest", "mill"],
  ["dawn", "cat"],
  ["night", "lighthouse"],
  ["dusk", "pines"],
];

function draw(w: number, h: number, sky: Sky, motif: string, seed: number) {
  const next = random(seed * 7919 + 13);
  const [top, middle, low, sun, land] = sky;
  const unit = Math.min(w, h);
  const horizon = h * 0.66;
  const sunX = w * (0.3 + next() * 0.4);
  const sunR = unit * 0.13;
  const stars = Array.from(
    { length: 90 },
    () =>
      `<circle cx="${next() * w}" cy="${next() * h * 0.42}" r="${0.6 + next() * 1.9}" opacity="${0.2 + next() * 0.7}"/>`,
  ).join("");
  const ridge = (y: number, height: number, opacity: number) => {
    let d = `M0 ${h}`;
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * w;
      const up = y - height * (0.25 + next() * 0.75);
      d += i === 0 ? ` L0 ${up}` : ` S${x - w / steps / 2} ${up} ${x} ${up}`;
    }
    return `<path d="${d} L${w} ${h}Z" fill="${land}" opacity="${opacity}"/>`;
  };
  const glints = Array.from({ length: 16 }, (_, i) => {
    const y = horizon + (h - horizon) * (i / 16) * 0.8;
    const half = sunR * (0.5 + next() * 1.3);
    return `<rect x="${sunX - half}" y="${y}" width="${half * 2}" height="${2 + i * 0.5}" rx="2" opacity="${0.55 - i * 0.03}"/>`;
  }).join("");
  const scale = unit / 260;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".55" stop-color="${middle}"/><stop offset="1" stop-color="${low}"/></linearGradient>
<radialGradient id="g"><stop stop-color="${sun}" stop-opacity=".85"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
<filter id="n"><feTurbulence baseFrequency=".8" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .5 -.12"/></filter></defs>
<rect width="${w}" height="${horizon + 2}" fill="url(#s)"/><g fill="#fff">${stars}</g>
<circle cx="${sunX}" cy="${horizon * 0.72}" r="${sunR * 3.4}" fill="url(#g)"/><circle cx="${sunX}" cy="${horizon * 0.72}" r="${sunR}" fill="${sun}"/>
${ridge(horizon, unit * 0.3, 0.32)}${ridge(horizon, unit * 0.17, 0.5)}
<rect y="${horizon}" width="${w}" height="${h - horizon}" fill="${middle}"/><rect y="${horizon}" width="${w}" height="${h - horizon}" fill="${top}" opacity=".55"/>
<g fill="${sun}">${glints}</g>${ridge(h * 0.9, unit * 0.12, 1)}
<g transform="translate(${w / 2 - 50 * scale} ${h * 0.85}) scale(${scale})" fill="${land}" color="${land}">${MOTIFS[motif]!(sun)}</g>
<rect width="${w}" height="${h}" filter="url(#n)" opacity=".1"/></svg>`;
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/_test(\?|$)/.test(url)) throw new Error("Only for a _test database.");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  const titles = await db.title.findMany({
    where: { type: { in: ["COMIC", "VIDEO"] } },
    orderBy: { slug: "asc" },
  });
  let rest = 0;
  for (const [i, title] of titles.entries()) {
    const [sky, motif] = ART[title.slug] ?? REST[rest++ % REST.length]!;
    const [w, h] = title.type === "VIDEO" ? [1280, 720] : [800, 1200];
    const svg = draw(w, h, SKIES[sky]!, motif, i + 1);
    const coverKey = `covers/${title.id}/${randomUUID()}.webp`;
    const path = `.dev-storage/public/${coverKey}`;
    await mkdir(dirname(path), { recursive: true });
    const picture = await sharp(Buffer.from(svg))
      .webp({ quality: 84 })
      .toBuffer();
    await writeFile(path, picture);
    const coverColors = await readCoverColors(picture);
    await db.title.update({
      where: { id: title.id },
      data: { coverKey, coverColors, coverColorsKey: coverKey },
    });
  }
  await db.$disconnect();
  console.log(`${titles.length} covers drawn`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
