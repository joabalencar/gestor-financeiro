import { importMovements, movementsFromIngest, scopeForToken } from "@/lib/bank";
import { json } from "@/lib/guard";

export async function POST(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const secret = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!secret) return json({ error: "Envie a chave no cabeçalho Authorization." }, 401);
  const text = await request.text();
  if (text.length > 400_000) return json({ error: "Pedido grande demais." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Não entendi o JSON." }, 400);
  }
  const parsed = movementsFromIngest(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  try {
    const scope = await scopeForToken(secret);
    if (!scope) return json({ error: "Chave inválida." }, 401);
    const result = await importMovements(scope, parsed.rows);
    return json(result, result.error ? 409 : 200);
  } catch {
    return json({ error: "Não foi possível lançar." }, 500);
  }
}
