import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const SERVER_API_URL = (
  process.env.API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:4000/api"
).replace(/\/+$/, "");

/**
 * Square PNG site icon / favicon (served at /site-icon).
 * Proxies the backend-generated square icon (built from the company logo)
 * so it is same-origin, crawlable by Googlebot, and always a square PNG.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sizeParam = url.searchParams.get("size") ?? "192";
  const size = ["48", "96", "144", "192", "512"].includes(sizeParam)
    ? sizeParam
    : "192";
  try {
    const upstream = await fetch(
      `${SERVER_API_URL}/company-profile/icon?size=${size}`,
      { cache: "no-store" },
    );
    if (upstream.ok) {
      const buffer = await upstream.arrayBuffer();
      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control":
            "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  } catch {
    // fall through to the bundled square fallback icon
  }
  try {
    const fallback = await readFile(
      path.join(
        process.cwd(),
        "public",
        size === "512" ? "icon-512.png" : "icon-192.png",
      ),
    );
    return new Response(new Uint8Array(fallback), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch {
    return new Response("Icon not found", { status: 404 });
  }
}
