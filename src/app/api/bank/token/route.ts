import { rotateToken, tokenStatus } from "@/lib/bank";
import { json, rejectCrossSite, requireViewer } from "@/lib/guard";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    return json(await tokenStatus({ owner: viewer.sub, stage: viewer.stage }));
  } catch {
    return json({ error: "Não foi possível consultar a chave." }, 500);
  }
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    const token = await rotateToken({ owner: viewer.sub, stage: viewer.stage });
    return json({ token });
  } catch {
    return json({ error: "Não foi possível gerar a chave." }, 500);
  }
}
