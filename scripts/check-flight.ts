/**
 * Times the flight of a cover on a production build, which loads skeletons ahead
 * as the live site does. `next dev`, where the browser tests run, does not.
 *
 * Builds and starts the site by itself, with made-up storage and video accounts
 * and the sample covers of `scripts/draw-covers.ts`. The browser can reach this
 * computer only. Needs the accounts of `e2e/prepare-database.ts`.
 *
 *   pnpm exec tsx scripts/check-flight.ts <folder for pictures>
 */
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, normalize } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { readE2eAccounts } from "../e2e/support/accounts";
import { forgetSeen, recordFlights, seenSoFar } from "../e2e/support/flights";
import { messages } from "../src/messages/en";

const PORT = 3310;
const CDN_PORT = 3311;
const base = `http://localhost:${PORT}`;
const COVERS = ".dev-storage/public";
const MADE_UP = "made-up";
const ENV = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_DIST_DIR: "",
  APP_ORIGIN: base,
  NEXT_PUBLIC_CDN_URL: `http://localhost:${CDN_PORT}`,
  CONTACT_EMAIL: "build@example.invalid",
  STORAGE_DRIVER: "b2",
  B2_ENDPOINT: "https://b2.example.invalid",
  B2_REGION: MADE_UP,
  B2_KEY_ID: MADE_UP,
  B2_APPLICATION_KEY: MADE_UP,
  B2_PRIVATE_BUCKET: MADE_UP,
  B2_PUBLIC_BUCKET: MADE_UP,
  VIDEO_DRIVER: "bunny",
  BUNNY_LIBRARY_ID: MADE_UP,
  BUNNY_API_KEY: MADE_UP,
  BUNNY_WEBHOOK_SECRET: MADE_UP,
  BUNNY_TOKEN_KEY: MADE_UP,
} as const;

/** A tap must show something within this time, even on a slow connection. */
const MAX_START_MS = 150;
const SLOW_ANSWER_MS = 600;
const SETTLE_MS = 700;
const RUNS = 3;

const TITLES = [
  { path: "/browse", slug: "wind-knight", key: "comic" },
  { path: "/videos", slug: "behind-the-pages", key: "video" },
] as const;

const WAYS = [
  { name: "fast answer", latency: 0, noCache: false },
  { name: "slow answer", latency: SLOW_ANSWER_MS, noCache: false },
  {
    name: "slow answer, cover not cached",
    latency: SLOW_ANSWER_MS,
    noCache: true,
  },
] as const;

/** Stands in for the image CDN. */
const cdn = createServer((request, response) => {
  const path = normalize(new URL(request.url!, base).pathname);
  readFile(join(COVERS, path)).then(
    (body) =>
      response
        .writeHead(200, {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        })
        .end(body),
    () => response.writeHead(404).end(),
  );
});

async function untilUp() {
  for (let i = 0; i < 60; i++) {
    const up = await fetch(`${base}/health`).then(
      ({ ok }) => ok,
      () => false,
    );
    if (up) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The site did not start");
}

async function signIn(page: Page) {
  const { email, password } = readE2eAccounts().reader;
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(messages.auth.email).fill(email);
  await page.getByLabel(messages.auth.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: messages.auth.submit }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

const middle = (numbers: number[]) =>
  numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)]!;

async function measure(out: string): Promise<boolean> {
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"],
  });
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  // tsx wraps named functions in a helper that the page does not have.
  await page.addInitScript("globalThis.__name = (value) => value");
  await recordFlights(page);
  await signIn(page);
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  let good = true;

  for (const { name, latency, noCache } of WAYS) {
    for (const { path, slug, key } of TITLES) {
      const starts: number[] = [];
      const arrivals: number[] = [];
      for (let run = 0; run < RUNS; run++) {
        await page.goto(base + path, { waitUntil: "networkidle" });
        const card = page
          .locator(`[data-card][href="/titles/${slug}"]`)
          .first();
        await card.scrollIntoViewIfNeeded();
        await page.waitForTimeout(SETTLE_MS);
        await session.send("Network.setCacheDisabled", {
          cacheDisabled: noCache,
        });
        await session.send("Network.emulateNetworkConditions", {
          offline: false,
          latency,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        await forgetSeen(page);
        await card.click({ noWaitAfter: true });
        if (latency && run === 0) {
          await page.waitForTimeout(SLOW_ANSWER_MS / 2);
          await page.screenshot({
            path: join(out, `${key}-${noCache ? "no-cache-" : ""}skeleton.png`),
          });
        }
        await page.locator("article h1:visible").waitFor();
        const { flights, skeletons, pageMs } = await seenSoFar(page);
        arrivals.push(pageMs!);
        const first = flights[0];
        const known = skeletons[0]?.cover !== null;
        if (!first || first.to.width <= first.from.width || !known)
          good = false;
        starts.push(first?.startMs ?? Infinity);
        await session.send("Network.setCacheDisabled", {
          cacheDisabled: false,
        });
        await session.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
      }
      const start = middle(starts);
      good &&= start <= MAX_START_MS;
      console.log(
        `${key}, ${name}: flies after ${start} ms, page after ${middle(arrivals)} ms`,
      );
    }
  }
  await browser.close();
  return good;
}

async function main() {
  const [out = "flight"] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const build = spawnSync("pnpm", ["exec", "next", "build"], {
    env: ENV,
    encoding: "utf8",
  });
  if (build.status !== 0) throw new Error(build.stdout + build.stderr);
  cdn.listen(CDN_PORT);
  const site = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)],
    { env: ENV, stdio: "ignore" },
  );
  try {
    await untilUp();
    const good = await measure(out);
    console.log(good ? "Flights: good" : "Flights: missing or late");
    if (!good) process.exitCode = 1;
  } finally {
    site.kill();
    cdn.close();
    cdn.closeAllConnections();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
