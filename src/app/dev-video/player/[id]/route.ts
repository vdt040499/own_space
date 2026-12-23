import { connection } from "next/server";
import { devVideoDisabled } from "@/server/video/dev-upload";

/** Development only: a placeholder where Bunny's player would be. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection();
  const { id } = await params;
  if (devVideoDisabled() || !/^[a-z0-9-]+$/i.test(id)) {
    return new Response(null, { status: 404 });
  }
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Local player</title>` +
      `<body style="margin:0;display:grid;place-items:center;height:100vh;background:#000;color:#fff;font:14px sans-serif">` +
      `<p>Trình phát giả lập: ${id}</p>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
