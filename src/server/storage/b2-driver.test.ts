import { describe, expect, it } from "vitest";
import { createB2Driver } from "./b2-driver";

const CONFIG = {
  endpoint: "https://s3.us-west-004.backblazeb2.com",
  region: "us-west-004",
  keyId: "004keyid0000000000000001",
  applicationKey: "SECRET-APPLICATION-KEY-VALUE",
  privateBucket: "priv-bucket",
  publicBucket: "pub-bucket",
};

const NO_WAIT = { retryDelayMs: 0 };

type Call = { url: string; method: string; headers: Headers };

function fakeFetch(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const call = { url: req.url, method: req.method, headers: req.headers };
    calls.push(call);
    return respond(call);
  };
  return { impl: impl as typeof fetch, calls };
}

describe("B2 storage driver", () => {
  it("presigns a PUT on the private bucket without leaking the secret", async () => {
    const { impl, calls } = fakeFetch(() => new Response(null));
    const out = await createB2Driver(CONFIG, impl).createUploadUrl(
      "uploads/c1/a b.png",
      "image/png",
    );
    const url = new URL(out.url);
    expect(url.origin).toBe(CONFIG.endpoint);
    expect(url.pathname).toBe("/priv-bucket/uploads/c1/a%20b.png");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Credential")).toContain(CONFIG.keyId);
    expect(out.url).not.toContain(CONFIG.applicationKey);
    expect(out.expiresAt.getTime()).toBeGreaterThan(Date.now() + 590_000);
    expect(out.expiresAt.getTime()).toBeLessThan(Date.now() + 610_000);
    expect(calls).toHaveLength(0);
  });

  it("maps a 404 HEAD to null and reads the size otherwise", async () => {
    const missing = fakeFetch(() => new Response(null, { status: 404 }));
    expect(
      await createB2Driver(CONFIG, missing.impl).head("private", "k.png"),
    ).toBeNull();

    const found = fakeFetch(
      () =>
        new Response(null, {
          status: 200,
          headers: { "content-length": "1234" },
        }),
    );
    expect(
      await createB2Driver(CONFIG, found.impl).head("private", "k.png"),
    ).toEqual({
      size: 1234,
    });
    expect(found.calls[0]?.method).toBe("HEAD");
  });

  it("sends immutable Cache-Control for public objects only", async () => {
    const { impl, calls } = fakeFetch(
      () => new Response(null, { status: 200 }),
    );
    const s = createB2Driver(CONFIG, impl);
    await s.put(
      "public",
      "comics/t/c/r/1.webp",
      Buffer.from("x"),
      "image/webp",
    );
    await s.put("private", "uploads/c/a.png", Buffer.from("x"), "image/png");
    expect(calls[0]?.url).toContain("/pub-bucket/comics/t/c/r/1.webp");
    expect(calls[0]?.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(calls[0]?.headers.get("content-type")).toBe("image/webp");
    expect(calls[1]?.headers.get("cache-control")).toBeNull();
    expect(calls[0]?.headers.get("authorization")).toContain(
      "AWS4-HMAC-SHA256",
    );
  });

  it("hands fetch a URL and the raw bytes, never a Request", async () => {
    // Next.js rebuilds a Request around its body stream inside server actions.
    // That drops Content-Length, and B2 answers 411 MissingContentLength.
    const seen: { input: unknown; init?: RequestInit }[] = [];
    const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ input, init });
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    await createB2Driver(CONFIG, impl).put(
      "public",
      "k.webp",
      Buffer.from("page"),
      "image/webp",
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]?.input).toBe(`${CONFIG.endpoint}/pub-bucket/k.webp`);
    expect(seen[0]?.init?.method).toBe("PUT");
    expect(seen[0]?.init?.body).toEqual(new Uint8Array(Buffer.from("page")));
    expect(seen[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("stops reading and throws too_large once the stream passes maxBytes", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(10));
        if (pulled > 1000) controller.close();
      },
    });
    const { impl } = fakeFetch(() => new Response(body, { status: 200 }));
    await expect(
      createB2Driver(CONFIG, impl).get("private", "k.png", 25),
    ).rejects.toMatchObject({ code: "too_large" });
    expect(pulled).toBeLessThan(10);
  });

  it("returns the body when it fits and not_found on 404", async () => {
    const ok = fakeFetch(() => new Response("hello", { status: 200 }));
    expect(
      (
        await createB2Driver(CONFIG, ok.impl).get("private", "k", 100)
      ).toString(),
    ).toBe("hello");
    const nf = fakeFetch(() => new Response(null, { status: 404 }));
    await expect(
      createB2Driver(CONFIG, nf.impl).get("private", "k", 100),
    ).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("treats a missing object on delete as success and other errors as request_failed", async () => {
    const nf = fakeFetch(() => new Response(null, { status: 404 }));
    await expect(
      createB2Driver(CONFIG, nf.impl).delete("public", "k"),
    ).resolves.toBeUndefined();
    const bad = fakeFetch(() => new Response(null, { status: 500 }));
    await expect(
      createB2Driver(CONFIG, bad.impl, NO_WAIT).delete("public", "k"),
    ).rejects.toMatchObject({
      code: "request_failed",
    });
  });

  it("retries a busy or unreachable storage, signing each attempt", async () => {
    let attempt = 0;
    const { impl, calls } = fakeFetch(() => {
      attempt += 1;
      if (attempt === 1) throw new TypeError("network");
      return new Response(null, { status: attempt === 2 ? 503 : 200 });
    });
    await createB2Driver(CONFIG, impl, NO_WAIT).put(
      "public",
      "k",
      Buffer.from("x"),
      "image/webp",
    );
    expect(calls).toHaveLength(3);
    expect(calls[2]?.headers.get("authorization")).toContain(
      "AWS4-HMAC-SHA256",
    );
  });

  it("gives up after three attempts and does not retry a refusal", async () => {
    const busy = fakeFetch(() => new Response(null, { status: 503 }));
    await expect(
      createB2Driver(CONFIG, busy.impl, NO_WAIT).head("private", "k"),
    ).rejects.toMatchObject({ code: "request_failed" });
    expect(busy.calls).toHaveLength(3);

    const denied = fakeFetch(() => new Response(null, { status: 403 }));
    await expect(
      createB2Driver(CONFIG, denied.impl, NO_WAIT).head("private", "k"),
    ).rejects.toMatchObject({ code: "request_failed" });
    expect(denied.calls).toHaveLength(1);
  });
});
