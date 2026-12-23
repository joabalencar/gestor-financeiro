import {
  clearSessionCookie,
  createHousehold,
  enterHousehold,
  readSession,
  revokeSession,
  sessionCookie,
} from "@/lib/household";
import { sql } from "@/lib/db";
import { json, rejectCrossSite, readJson } from "@/lib/guard";

export async function GET(request: Request) {
  try {
    const session = await readSession(request);
    if (!session) return json({ error: "Entre na conta da família." }, 401);
    const members = await sql<{ name: string }>(
      "select name from members where household_id=$1 order by created_at",
      [session.householdId],
    );
    return json({
      name: session.name,
      householdName: session.householdName,
      code: session.code,
      members: members.map((m) => m.name),
    });
  } catch {
    return json({ error: "Não foi possível abrir a conta." }, 500);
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
    const result =
      mode === "create"
        ? await createHousehold({ name, password })
        : await enterHousehold({ name, password, code: typeof record.code === "string" ? record.code : "" });
    if ("error" in result) return json({ error: result.error }, 400);
    return new Response(
      JSON.stringify({
        name: result.session.name,
        householdName: result.session.householdName,
        code: result.session.code,
      }),
      {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "private, no-store",
          "set-cookie": sessionCookie(result.token, request),
        },
      },
    );
  } catch {
    return json({ error: "Não foi possível entrar." }, 500);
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
