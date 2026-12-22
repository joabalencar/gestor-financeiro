import { cashDelta } from "@/lib/reserve";
import { sql, withBookLock } from "@/lib/db";
import { validateHistory, type Move, type SavedMove } from "@/lib/reserve";

type Scope = { owner: string; stage: string };

export async function readMoves({ owner, stage }: Scope) {
  const rows = await sql<SavedMove>(
    `select id, kind, amount_cents as "amountCents", occurred_on::text as "occurredOn"
       from reserve_moves where owner=$1 and stage=$2 order by occurred_on, sequence_id`,
    [owner, stage],
  );
  return rows.map((row) => ({ ...row, amountCents: Number(row.amountCents) }));
}

export async function insertMoves(scope: Scope, moves: Move[]) {
  if (!moves.length) return;
  await sql(
    `insert into reserve_moves (id, owner, stage, kind, amount_cents, occurred_on)
     select x.id,$1,$2,x.kind,x."amountCents",x."occurredOn"
     from jsonb_to_recordset($3::jsonb) as x(id text, kind text, "amountCents" bigint, "occurredOn" date, pos int)
     order by x.pos`,
    [
      scope.owner,
      scope.stage,
      JSON.stringify(moves.map((move, pos) => ({ ...move, id: crypto.randomUUID(), pos }))),
    ],
  );
}

export function addMove(scope: Scope, move: Move) {
  return withBookLock(scope, async () => {
    const existing = await readMoves(scope);
    if (move.kind === "opening" && existing.length) return "A reserva já tem movimentações.";
    const error = validateHistory([...existing, move]);
    if (error) return error;
    if (move.kind === "deposit") {
      const result = await sql<{ net: string }>(
        `select coalesce(sum(case when kind='income' then amount_cents else -amount_cents end),0) as net
           from entries where owner=$1 and stage=$2 and status='pago' and occurred_on<=$3::date and category not in ('Rendimento do Porquinho','Correção do Porquinho','Saldo inicial do Porquinho')`,
        [scope.owner, scope.stage, move.occurredOn],
      );
      const available =
        Number(result[0].net) +
        existing.reduce((n, m) => (m.occurredOn <= move.occurredOn ? n + cashDelta(m) : n), 0);
      if (move.amountCents > available) return "O valor ultrapassa o saldo acumulado em conta.";
    }
    await insertMoves(scope, [move]);
    return null;
  });
}

export function removeMove(scope: Scope, id: string) {
  return withBookLock(scope, async () => {
    const moves = await readMoves(scope);
    const remaining = moves.filter((move) => move.id !== id);
    if (remaining.length === moves.length) return "Movimentação não encontrada.";
    const error = validateHistory(remaining);
    if (error) return error;
    await sql("delete from reserve_moves where owner=$1 and stage=$2 and id=$3", [
      scope.owner,
      scope.stage,
      id,
    ]);
    return null;
  });
}
