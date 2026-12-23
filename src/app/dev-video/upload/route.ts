import { connection } from "next/server";
import { MAX_VIDEO_BYTES } from "@/lib/video-limits";
import { devVideoStore } from "@/server/video/dev-store";
import {
  devVideoDisabled,
  signedVideoId,
  TUS_HEADERS,
} from "@/server/video/dev-upload";

/** The file name from a TUS `Upload-Metadata` header ("key base64, …"). */
function fileName(metadata: string): string {
  const pair = metadata
    .split(",")
    .map((part) => part.trim().split(" "))
    .find(([key]) => key === "title");
  return pair?.[1] ? Buffer.from(pair[1], "base64").toString("utf8") : "";
}

/**
 * Development only: starts a resumable upload the way Bunny's TUS endpoint
 * would. Public on purpose (the signature is the credential), and 404 anywhere
 * but `next dev` with the `local` video driver.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (devVideoDisabled()) return new Response(null, { status: 404 });
  const id = signedVideoId(request.headers);
  if (!id) return new Response(null, { status: 401 });

  const size = Number(request.headers.get("Upload-Length"));
  if (!Number.isInteger(size) || size < 1 || size > MAX_VIDEO_BYTES) {
    return new Response(null, { status: 400 });
  }
  const name = fileName(request.headers.get("Upload-Metadata") ?? "");
  if (!(await devVideoStore().start(id, size, name))) {
    return new Response(null, { status: 404 });
  }
  return new Response(null, {
    status: 201,
    headers: { ...TUS_HEADERS, Location: `/dev-video/upload/${id}` },
  });
}
