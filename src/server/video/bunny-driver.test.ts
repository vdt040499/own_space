import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createBunnyDriver } from "./bunny-driver";
import { VideoError } from "./types";

const CONFIG = {
  libraryId: "123",
  apiKey: "API-KEY",
  webhookSecret: "READ-ONLY",
  tokenKey: "TOKEN-KEY",
  siteOrigin: "https://site.example",
};
const NOW = new Date("2026-01-01T00:00:00Z");
const NO_WAIT = { retryDelayMs: 0 };
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

function fake(respond: (call: Request) => Response) {
  const calls: Request[] = [];
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push(request.clone() as Request);
    return respond(request);
  };
  return { impl: impl as typeof fetch, calls };
}

const driver = (impl?: typeof fetch) =>
  createBunnyDriver(CONFIG, impl, NO_WAIT);

describe("signUpload", () => {
  it("signs an upload without exposing the key", () => {
    const { endpoint, headers } = driver().signUpload("vid", NOW);
    const expire = String(NOW.getTime() / 1000 + 86400);
    expect(endpoint).toBe("https://video.bunnycdn.com/tusupload");
    expect(headers).toEqual({
      AuthorizationSignature: sha(`123API-KEY${expire}vid`),
      AuthorizationExpire: expire,
      LibraryId: "123",
      VideoId: "vid",
    });
  });
});

describe("API calls", () => {
  it("creates a video with the key in the header", async () => {
    const { impl, calls } = fake(() => Response.json({ guid: "new-id" }));
    expect(await driver(impl).create("Title - 1")).toBe("new-id");
    expect(calls[0]?.url).toBe("https://video.bunnycdn.com/library/123/videos");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.headers.get("AccessKey")).toBe("API-KEY");
    expect(await calls[0]?.json()).toEqual({ title: "Title - 1" });
  });

  it.each([
    [0, { state: "waiting" }],
    [1, { state: "processing" }],
    [2, { state: "processing" }],
    [3, { state: "processing" }],
    [4, { state: "ready", durationSec: 90 }],
    [5, { state: "failed", code: "encode_failed" }],
    [6, { state: "failed", code: "upload_failed" }],
    [7, { state: "processing" }],
    [8, { state: "processing" }],
    [99, { state: "processing" }],
  ])("maps API status %i", async (status, expected) => {
    const { impl } = fake(() =>
      Response.json({ guid: "vid", status, length: 90 }),
    );
    expect(await driver(impl).get("vid")).toEqual(expected);
  });

  it("gives null for a missing video and accepts deleting one", async () => {
    const { impl } = fake(() => new Response(null, { status: 404 }));
    expect(await driver(impl).get("vid")).toBeNull();
    await expect(driver(impl).delete("vid")).resolves.toBeUndefined();
  });

  it("retries a busy or unreachable API, then gives up", async () => {
    let attempt = 0;
    const flaky = fake(() => {
      if (++attempt === 1) throw new TypeError("network");
      return new Response(null, { status: 503 });
    });
    await expect(driver(flaky.impl).get("vid")).rejects.toThrow(VideoError);
    expect(flaky.calls).toHaveLength(3);
  });

  it("does not retry a refusal", async () => {
    const denied = fake(() => new Response(null, { status: 401 }));
    await expect(driver(denied.impl).get("vid")).rejects.toThrow(VideoError);
    expect(denied.calls).toHaveLength(1);
  });

  it("never retries create, which could make a second video", async () => {
    const busy = fake(() => new Response(null, { status: 503 }));
    await expect(driver(busy.impl).create("t")).rejects.toThrow(VideoError);
    expect(busy.calls).toHaveLength(1);
  });

  it("rejects an answer that is not what the API documents", async () => {
    const { impl } = fake(() => Response.json({ nope: true }));
    await expect(driver(impl).get("vid")).rejects.toThrow(VideoError);
  });
});

describe("thumbnail", () => {
  const IMAGE_URL = "https://vz-1.b-cdn.net/vid/thumbnail.jpg";
  const withImage = (
    image: () => Response,
    thumbnailUrl: unknown = IMAGE_URL,
  ) =>
    fake((call) =>
      call.url === IMAGE_URL ? image() : Response.json({ thumbnailUrl }),
    );

  it("downloads it as the site, without sending the API key to the CDN", async () => {
    const { impl, calls } = withImage(() => new Response("jpeg"));
    expect((await driver(impl).thumbnail("vid"))?.toString()).toBe("jpeg");
    expect(calls[0]?.headers.get("AccessKey")).toBe("API-KEY");
    expect(calls[1]?.url).toBe(IMAGE_URL);
    expect(calls[1]?.headers.get("AccessKey")).toBeNull();
  });

  it("names the site as Referer, which Bunny's file protection checks", async () => {
    // Read from the init: `new Request` moves this header out of `headers`.
    const referers: (string | null)[] = [];
    const impl = (async (url: string, init?: RequestInit) => {
      referers.push(new Headers(init?.headers).get("referer"));
      return url === IMAGE_URL
        ? new Response("jpeg")
        : Response.json({ thumbnailUrl: IMAGE_URL });
    }) as typeof fetch;
    await driver(impl).thumbnail("vid");
    expect(referers).toEqual([null, "https://site.example/"]);
  });

  it("gives null when the video or its thumbnail does not exist", async () => {
    const none = withImage(() => new Response("x"), null);
    expect(await driver(none.impl).thumbnail("vid")).toBeNull();
    const gone = withImage(() => new Response(null, { status: 404 }));
    expect(await driver(gone.impl).thumbnail("vid")).toBeNull();
    const noVideo = fake(() => new Response(null, { status: 404 }));
    expect(await driver(noVideo.impl).thumbnail("vid")).toBeNull();
  });

  it("reports a refusal, a huge file and an address that is not https", async () => {
    const refused = withImage(() => new Response(null, { status: 403 }));
    await expect(driver(refused.impl).thumbnail("vid")).rejects.toThrow(
      "thumbnail answered 403",
    );
    const huge = withImage(
      () => new Response("x", { headers: { "content-length": "99999999" } }),
    );
    await expect(driver(huge.impl).thumbnail("vid")).rejects.toThrow(
      VideoError,
    );
    const plain = withImage(() => new Response("x"), "http://internal/x.jpg");
    await expect(driver(plain.impl).thumbnail("vid")).rejects.toThrow(
      VideoError,
    );
    expect(plain.calls).toHaveLength(1);
  });
});

describe("thumbnails", () => {
  const FOLDER = "https://vz-1.b-cdn.net/vid";

  it("collects the stills that exist, the default one first", async () => {
    const { impl, calls } = fake((call) => {
      if (!call.url.startsWith(FOLDER)) {
        return Response.json({ thumbnailUrl: `${FOLDER}/thumbnail.jpg` });
      }
      return /_[45]\.jpg$/.test(call.url)
        ? new Response(null, { status: 404 })
        : new Response(call.url.split("/").at(-1));
    });
    const stills = await driver(impl).thumbnails("vid");
    expect(stills.map(String)).toEqual([
      "thumbnail.jpg",
      "thumbnail_1.jpg",
      "thumbnail_2.jpg",
      "thumbnail_3.jpg",
    ]);
    expect(calls).toHaveLength(7);
  });

  it("gives a still once when the default one is a numbered one", async () => {
    const { impl } = fake((call) => {
      if (!call.url.startsWith(FOLDER)) {
        return Response.json({ thumbnailUrl: `${FOLDER}/thumbnail.jpg` });
      }
      const name = call.url.split("/").at(-1);
      return new Response(name === "thumbnail.jpg" ? "thumbnail_3.jpg" : name);
    });
    const stills = await driver(impl).thumbnails("vid");
    expect(stills.map(String)).toEqual([
      "thumbnail_3.jpg",
      "thumbnail_1.jpg",
      "thumbnail_2.jpg",
      "thumbnail_4.jpg",
      "thumbnail_5.jpg",
    ]);
  });

  it("gives none for a video without a thumbnail", async () => {
    const none = fake(() => Response.json({ thumbnailUrl: null }));
    expect(await driver(none.impl).thumbnails("vid")).toEqual([]);
  });
});

describe("MP4 files", () => {
  const FOLDER = "https://vz-1.b-cdn.net/vid";
  const VIDEO = {
    hasMP4Fallback: true,
    availableResolutions: "360p,720p,480p",
    thumbnailUrl: `${FOLDER}/thumbnail.jpg?v=2`,
  };
  const withFile = (file: () => Response, video: object = VIDEO) =>
    fake((call) =>
      call.url.startsWith(FOLDER) ? file() : Response.json(video),
    );

  it.each([
    ["the best quality", {}, 720],
    ["nothing above 1080p", { availableResolutions: "1080p,2160p" }, 1080],
    ["none without the fallback", { hasMP4Fallback: false }, null],
    ["none without a quality", { availableResolutions: null }, null],
    ["none without an address", { thumbnailUrl: null }, null],
  ])("knows %s", async (_, change, height) => {
    const { impl } = withFile(() => new Response(), { ...VIDEO, ...change });
    expect(await driver(impl).mp4Height("vid")).toBe(height);
  });

  it("gives null for a missing video or file", async () => {
    const noVideo = fake(() => new Response(null, { status: 404 }));
    expect(await driver(noVideo.impl).mp4Height("vid")).toBeNull();
    expect(await driver(noVideo.impl).openMp4("vid")).toBeNull();
    const noFile = withFile(() => new Response(null, { status: 404 }));
    expect(await driver(noFile.impl).openMp4("vid")).toBeNull();
  });

  it("opens the file as the site, without sending the API key to the CDN", async () => {
    const sent: { url: string; headers: Headers }[] = [];
    // Read from the init: `new Request` moves Referer out of `headers`.
    const impl = (async (url: string, init?: RequestInit) => {
      sent.push({ url, headers: new Headers(init?.headers) });
      return url.startsWith(FOLDER)
        ? new Response("mp4", { headers: { etag: '"1"' } })
        : Response.json(VIDEO);
    }) as typeof fetch;
    const file = await driver(impl).openMp4("vid");
    expect(await file?.text()).toBe("mp4");
    expect(file?.headers.get("etag")).toBe('"1"');
    expect(sent[1]?.url).toBe(`${FOLDER}/play_720p.mp4`);
    expect(sent[1]?.headers.get("referer")).toBe("https://site.example/");
    expect(sent[1]?.headers.get("accesskey")).toBeNull();
    expect(sent[1]?.headers.get("range")).toBeNull();
  });

  it("asks for a part when the browser continues a download", async () => {
    const { impl, calls } = withFile(
      () =>
        new Response("4", {
          status: 206,
          headers: { "content-range": "bytes 3-3/4" },
        }),
    );
    const file = await driver(impl).openMp4("vid", {
      range: "bytes=3-",
      ifRange: '"1"',
    });
    expect(file?.status).toBe(206);
    expect(file?.headers.get("content-range")).toBe("bytes 3-3/4");
    expect(calls[1]?.headers.get("range")).toBe("bytes=3-");
    expect(calls[1]?.headers.get("if-range")).toBe('"1"');
  });

  it("says a part is past the end, without the length of a body it drops", async () => {
    const { impl } = withFile(
      () =>
        new Response("<html>", {
          status: 416,
          headers: { "content-range": "bytes */4", "content-length": "6" },
        }),
    );
    const file = await driver(impl).openMp4("vid", { range: "bytes=9-" });
    expect(file?.status).toBe(416);
    expect(Object.fromEntries(file!.headers)).toEqual({
      "content-range": "bytes */4",
    });
  });

  it("does not pass on a strange Range", async () => {
    const { impl, calls } = withFile(() => new Response("mp4"));
    await driver(impl).openMp4("vid", { range: "bytes=0-1,5-9" });
    expect(calls[1]?.headers.get("range")).toBeNull();
  });

  it("reports a refusal", async () => {
    const { impl } = withFile(() => new Response(null, { status: 403 }));
    await expect(driver(impl).openMp4("vid")).rejects.toThrow(
      "file answered 403",
    );
  });
});

describe("embedUrl", () => {
  it("signs an expiring token and leaks no secret", () => {
    const url = new URL(driver().embedUrl("vid", NOW));
    const expires = NOW.getTime() / 1000 + 6 * 3600;
    expect(url.origin + url.pathname).toBe(
      "https://player.mediadelivery.net/embed/123/vid",
    );
    expect(url.searchParams.get("token")).toBe(sha(`TOKEN-KEYvid${expires}`));
    expect(url.searchParams.get("expires")).toBe(String(expires));
    expect(url.searchParams.get("rememberPosition")).toBe("true");
    for (const secret of ["API-KEY", "TOKEN-KEY", "READ-ONLY"]) {
      expect(url.toString()).not.toContain(secret);
    }
  });

  it("neither plays nor downloads until the viewer presses play", () => {
    const url = new URL(driver().embedUrl("vid", NOW));
    expect(url.searchParams.get("autoplay")).toBe("false");
    expect(url.searchParams.get("preload")).toBe("false");
  });

  it("gives the same URL within an hour, so a re-render keeps the player", () => {
    const at = (minutes: number) =>
      driver().embedUrl("vid", new Date(NOW.getTime() + minutes * 60_000));
    expect(at(1)).toBe(at(59));
    const expires = Number(new URL(at(59)).searchParams.get("expires"));
    expect(expires - (NOW.getTime() / 1000 + 59 * 60)).toBeGreaterThanOrEqual(
      6 * 3600,
    );
  });
});

describe("readWebhook", () => {
  const sign = (body: string) =>
    new Headers({
      "x-bunnystream-signature": createHmac("sha256", "READ-ONLY")
        .update(body)
        .digest("hex"),
    });
  const body = JSON.stringify({ VideoLibraryId: 123, VideoGuid: "vid" });

  it("accepts an authentic event", () => {
    expect(driver().readWebhook(body, sign(body))).toEqual({ videoId: "vid" });
  });

  it.each([
    ["a changed body", `${body} `, sign(body)],
    ["a missing signature", body, new Headers()],
    [
      "a short signature",
      body,
      new Headers({ "x-bunnystream-signature": "ab" }),
    ],
    ["a signed body that is not JSON", "hello", sign("hello")],
  ])("refuses %s", (_name, raw, headers) => {
    expect(driver().readWebhook(raw, headers)).toBeNull();
  });

  it("refuses an event for another library", () => {
    const other = JSON.stringify({ VideoLibraryId: 9, VideoGuid: "vid" });
    expect(driver().readWebhook(other, sign(other))).toBeNull();
  });
});
