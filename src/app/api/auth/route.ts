import { clearSessionCookie, createHousehold, enterHousehold, readSession, revokeSession, sessionCookie } from "@/lib/household";
import { json, rejectCrossSite, readJson } from "@/lib/guard";

function safeDetail(error: unknown): string {
  const names = [
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL",
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL_NON_POOLING",
    "NEON_DATABASE_URL",
  ].filter((name) => (process.env[name] ?? "").trim() !== "");
  const message = error instanceof Error ? error.message : "erro desconhecido";
  return `${message} | vars: ${names.join(",") || "nenhuma"}`.replace(/postgres(?:ql)?:\/\/\S+/gi, "[banco]").slice(0, 240);
}

export async function GET(request: Request) {
  try {
    const session = await readSession(request);
    if (!session) return json({ error: "Entre na conta da família." }, 401);
    return json({ name: session.name, householdName: session.householdName, code: session.code });
  } catch (error) {
    return json({ error: "Não foi possível abrir a conta.", detail: safeDetail(error) }, 500);
  }
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const mode = record.mode === "create" || record.mode === "enter" ? record.mode : null;
  const name = typeof record.name === "string" ? record.name : "";
  const password = typeof record.password === "string" ? record.password : "";
  if (!mode) return json({ error: "Escolha criar ou entrar." }, 400);
  try {
    const result = mode === "create"
      ? await createHousehold({ name, password })
      : await enterHousehold({ name, password, code: typeof record.code === "string" ? record.code : "" });
    if ("error" in result) return json({ error: result.error }, 400);
    return new Response(JSON.stringify({ name: result.session.name, householdName: result.session.householdName, code: result.session.code }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "cache-control": "private, no-store",
        "set-cookie": sessionCookie(result.token, request),
      },
    });
  } catch (error) {
    return json({ error: "Não foi possível entrar.", detail: safeDetail(error) }, 500);
  }
}

export async function DELETE(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  await revokeSession(request).catch(() => undefined);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": clearSessionCookie(request),
    },
  });
}
