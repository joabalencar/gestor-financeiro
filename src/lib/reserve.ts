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
    transfer = 0;
  for (const row of entries) {
    if (!inPeriod(row.occurredOn, period)) continue;
    if (row.kind === "income") {
      if (row.status === "pago") income += row.amountCents;
      else expected += row.amountCents;
    } else if (row.status === "pago") paid += row.amountCents;
    else pending += row.amountCents;
  }
  for (const move of moves) {
    if (period === "ALL" || move.occurredOn.slice(0, 7) <= period) reserve += reserveDelta(move);
    if (inPeriod(move.occurredOn, period)) transfer += cashDelta(move);
  }
  const net = income - paid + transfer;
  return { income, paid, expected, pending, reserve, transfer, net, forecast: net + expected - pending };
}
export type Summary = ReturnType<typeof summarize>;
