import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";
import { readSession } from "@/lib/household";

const PRIVATE = { "cache-control": "private, no-store" };

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE });
}

export function rejectCrossSite(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site != null && site !== "" && site !== "same-origin" && site !== "none") {
    return json({ error: "Pedido recusado." }, 403);
  }
  if (site == null || site === "") {
    const origin = request.headers.get("origin");
    if (origin == null || origin === "null") {
      return json({ error: "Pedido recusado." }, 403);
    }
  }
  return null;
}

export async function requireViewer(request: Request): Promise<VerifiedIdentity | Response> {
  try {
    const session = await readSession(request);
    if (session) return householdViewer(session.name, session.householdId);
  } catch {
    return json({ error: "Não foi possível confirmar a conta." }, 500);
  }
  const identity = await requireIdentity(request);
  if (!(identity instanceof Response)) return identity;
  const onVercel = (process.env.VERCEL ?? "").trim() !== "" && (process.env.CURSOR_APP_ID ?? "").trim() === "";
  if (onVercel) return json({ error: "Entre na conta da família." }, 401);
  return new Response(identity.body, {
    status: identity.status,
    headers: { ...PRIVATE, "content-type": identity.headers.get("content-type") ?? "application/json" },
  });
}

function householdViewer(name: string, householdId: string): VerifiedIdentity {
  return {
    verified: true,
    simulated: false,
    token: "",
    sub: `home:${householdId}`,
    kind: "person",
    userId: 0,
    email: "",
    emailVerified: false,
    name,
    idp: { provider: "cursor", sub: householdId },
    stage: "production",
    expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    claims: {},
    appVisibility: "private",
  };
}

export async function readJson(request: Request): Promise<unknown | Response> {
  const text = await request.text();
  if (text.length > 8_000) return json({ error: "Pedido grande demais." }, 413);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Não entendi os dados enviados." }, 400);
  }
}
