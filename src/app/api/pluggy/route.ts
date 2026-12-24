import { readSession } from "@/lib/household";
import { json, readJson, rejectCrossSite } from "@/lib/guard";
import { credentials, SyncError } from "@/lib/pluggy";
import { configure, decide, status, sync, currentBalance } from "@/lib/inter-sync";
export const maxDuration = 60;
async function handle(req: Request) {
  try {
    const session = await readSession(req);
    if (!session) return json({ error: "Entre com o perfil da família." }, 401);
    const c = credentials();
    const cron = (process.env.CRON_SECRET?.trim().length ?? 0) >= 24;
    if (!c || c.member !== session.memberId || !cron) {
      if (req.method !== "GET") return json({ error: "Conexão indisponível." }, 403);
      return json({ ready: false, member: session.memberId, other: !!c && c.member !== session.memberId });
    }
    if (req.method === "GET" && new URL(req.url).searchParams.get("view") === "balance")
      return json(await currentBalance(c));
    if (req.method === "POST") {
      const body = await readJson(req);
      if (body instanceof Response) return body;
      const { action, since, share, remote, category } = (body ?? {}) as Record<string, unknown>;
      if (action === "auto" || action === "refresh") {
        const result = await sync(c, fetch, action === "auto" ? "auto" : "manual");
        return json({ ...result, ...(await currentBalance(c)) });
      }
      if (action === "pause") await configure(c, "", false, false);
      else if (action === "start" && typeof since === "string") {
        await configure(c, since, share === true, true);
        await sync(c);
      } else if (action === "sync") {
        const result = await sync(c);
        return json({ ...(await status(c)), limitedByApp: "limitedByApp" in result && result.limitedByApp });
      } else if (
        (action === "include" || action === "ignore") &&
        typeof remote === "string" &&
        typeof category === "string"
      )
        await decide(c, remote, category, action === "include");
      else return json({ error: "Operação inválida." }, 400);
    }
    return json(await status(c));
  } catch (e) {
    return json(
      { error: e instanceof SyncError ? e.message : "Não foi possível acessar a conexão do Inter." },
      503,
    );
  }
}
export const GET = handle;
export async function POST(req: Request) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  if (
    !req.headers.get("content-type")?.includes("application/json") ||
    (req.headers.get("sec-fetch-site") !== "same-origin" &&
      req.headers.get("origin") !== new URL(req.url).origin)
  )
    return json({ error: "Origem inválida." }, 403);
  return handle(req);
}
