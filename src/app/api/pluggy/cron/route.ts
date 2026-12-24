import { timingSafeEqual } from "node:crypto";
import { credentials } from "@/lib/pluggy";
import { sync } from "@/lib/inter-sync";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (!secret || secret.length < 24 || auth.length !== expected.length || !timingSafeEqual(auth, expected))
    return new Response(null, { status: 401 });
  const config = credentials();
  if (!config) return new Response(null, { status: 204 });
  try {
    await sync(config, fetch, "daily");
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
