import { after } from "next/server";
import { auth } from "@/lib/auth/auth";
import { reportError } from "@/lib/error-sink";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { SHARE_VISIT_MAX_BODY_BYTES } from "@/lib/share-visits/lists";
import { deviceFromUserAgent } from "@/lib/share-visits/device";
import { recordShareVisit } from "@/lib/share-visits/store";
import { countryFromHeader, parseShareVisit } from "@/lib/share-visits/validate";
import { readUsageRecording } from "@/lib/usage/switch";

// A cold or exhausted database must not hold a function open (pg has no connect timeout here).
export const maxDuration = 10;

const shareVisitLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

const NO_STORE = { "Cache-Control": "no-store" };

function status(code: number): Response {
  return new Response(null, { status: code, headers: NO_STORE });
}

export async function POST(req: Request): Promise<Response> {
  try {
    if (!shareVisitLimiter.allow(clientIp(req.headers))) return status(429);
    if (Number(req.headers.get("content-length")) > SHARE_VISIT_MAX_BODY_BYTES) return status(413);
    const text = await req.text();
    if (new TextEncoder().encode(text).byteLength > SHARE_VISIT_MAX_BODY_BYTES) return status(413);

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return status(204);
    }
    const wire = parseShareVisit(raw);
    if (!wire) return status(204);

    if (!(await readUsageRecording())) return status(204);
    const session = await auth();
    await recordShareVisit(wire, {
      country: countryFromHeader(req.headers.get("x-vercel-ip-country")),
      device: deviceFromUserAgent(req.headers.get("user-agent")),
      userId: session?.user.id ?? null,
    });
    return status(204);
  } catch {
    // A fixed message, never the original error: a database error can carry
    // connection detail that does not belong in the error sink. Reported after
    // the response, because the sink writes to the database that just failed.
    try {
      after(async () => {
        try {
          await reportError(new Error("Share visit was not stored"), { route: "/api/share-visit", source: "server" });
        } catch {}
      });
    } catch {}
    return status(503);
  }
}
