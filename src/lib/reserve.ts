import { incomeOf, expenseOf, pocketDelta, flow, REFUND } from "./pocket";
import type { FinanceEntry } from "./finance";
import { todayIso, validDate } from "./months";

export type Move = {
  kind: "opening" | "deposit" | "withdraw";
  occurredOn: string;
  amountCents: number;
};
export type SavedMove = Move & { id: string };
export const moveNames = { opening: "Saldo inicial", deposit: "Guardar", withdraw: "Usar reserva" };
export const moveLabels = {
  opening: "Saldo inicial da reserva",
  deposit: "Depósito na reserva",
  withdraw: "Resgate da reserva",
};

export function parseMove(raw: unknown): Move | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, occurredOn, amountCents } = raw as Record<string, unknown>;
  if (kind !== "opening" && kind !== "deposit" && kind !== "withdraw") return null;
  if (typeof occurredOn !== "string" || !validDate(occurredOn) || occurredOn > todayIso()) return null;
  if (
    typeof amountCents !== "number" ||
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    amountCents > 100_000_000_000
  )
    return null;
  return { kind, occurredOn, amountCents };
}

export function reserveDelta(move: Move) {
  return move.kind === "withdraw" ? -move.amountCents : move.amountCents;
}

export function cashDelta(move: Move) {
  return move.kind === "opening" ? 0 : -reserveDelta(move);
}

// Same-day movements preserve insertion order, even through backup and restore.
export function validateHistory(moves: Move[]): string | null {
  let value = 0;
  const sorted = [...moves].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  for (const [i, move] of sorted.entries()) {
    if (move.kind === "opening" && i !== 0)
      return "O saldo inicial precisa ser a primeira movimentação da reserva.";
    value += reserveDelta(move);
    if (!Number.isSafeInteger(value) || value < 0)
      return "Saldo insuficiente na reserva nessa data ou após uma movimentação posterior.";
  }
  return null;
}

export function inPeriod(date: string, period: string) {
  return period === "ALL" || date.startsWith(period);
}

export function summarize(entries: FinanceEntry[], moves: Move[], period: string) {
  let income = 0,
    paid = 0,
    expected = 0,
    pending = 0,
    reserve = 0,
    transfer = 0,
    net = 0,
    pig = 0,
    opening = 0,
    refunds = 0,
    overdue = 0;
  for (const e of entries) {
    const month = e.occurredOn.slice(0, 7);
    if (period !== "ALL" && month > period) continue;
    const current = inPeriod(e.occurredOn, period);
    if (e.status === "pago") {
      net += flow(e);
      pig += pocketDelta(e);
      if (!current) opening += flow(e);
      else {
        income += incomeOf(e);
        paid += expenseOf(e);
        if (e.category === REFUND) refunds -= expenseOf(e);
      }
    } else if (current) {
      expected += incomeOf(e);
      pending += expenseOf(e);
    } else overdue += expenseOf(e);
  }
  for (const move of moves) {
    if (period !== "ALL" && move.occurredOn.slice(0, 7) > period) continue;
    reserve += reserveDelta(move);
    net += cashDelta(move);
    if (inPeriod(move.occurredOn, period)) transfer += cashDelta(move);
    else opening += cashDelta(move);
  }
  const free = net - pending - overdue;
  return {
    income,
    paid,
    expected,
    pending,
    reserve,
    transfer,
    net,
    forecast: free + expected,
    pig,
    account: net - pig,
    free,
    opening,
    refunds,
    overdue,
  };
}
export type Summary = ReturnType<typeof summarize>;
