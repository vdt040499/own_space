import { connection } from "next/server";
import { devVideoStore } from "@/server/video/dev-store";
import {
  devVideoDisabled,
  signedVideoId,
  TUS_HEADERS,
} from "@/server/video/dev-upload";

type Context = { params: Promise<{ id: string }> };

/** 404 or 401 when the request may not touch this upload, else the video id. */
async function authorize(
  request: Request,
  { params }: Context,
): Promise<string | Response> {
  await connection();
  if (devVideoDisabled()) return new Response(null, { status: 404 });
  const { id } = await params;
  return signedVideoId(request.headers) === id
    ? id
    : new Response(null, { status: 401 });
}

/** Development only: how far an upload got, so the browser can resume it. */
export async function HEAD(
  request: Request,
  context: Context,
): Promise<Response> {
  const id = await authorize(request, context);
  if (typeof id !== "string") return id;
  const upload = await devVideoStore().offset(id);
  if (!upload) return new Response(null, { status: 404 });
  return new Response(null, {
    status: 200,
    headers: {
      ...TUS_HEADERS,
      "Upload-Offset": String(upload.offset),
      "Upload-Length": String(upload.size),
      "Cache-Control": "no-store",
    },
  });
}

/** Development only: one chunk. The bytes are counted and thrown away. */
export async function PATCH(
  request: Request,
  context: Context,
): Promise<Response> {
  const id = await authorize(request, context);
  if (typeof id !== "string") return id;
  // Read in pieces: the client sends a whole video as one chunk.
  let length = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
  }
  const next = await devVideoStore().append(
    id,
    Number(request.headers.get("Upload-Offset")),
    length,
  );
  if (next === null) return new Response(null, { status: 409 });
  return new Response(null, {
    status: 204,
    headers: { ...TUS_HEADERS, "Upload-Offset": String(next) },
  });
}
