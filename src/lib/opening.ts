import type { FinanceEntry } from "./finance";
import { ACCOUNT, flow, pocketDelta, signed } from "./pocket";
import { cashDelta, type Move } from "./reserve";
import type { ParsedMovement } from "./statement";
import { validDate } from "./months";

export type Opening = { start: string; end: string; opening: number };
export const AUTO_NAME = "Saldo inicial da conta • Inter (PDF)";
export function validOpening(value: unknown): value is Opening {
  if (!value || typeof value !== "object") return false;
  const { start, end, opening } = value as Opening;
  return (
    typeof start === "string" &&
    typeof end === "string" &&
    validDate(start) &&
    validDate(end) &&
    start <= end &&
    Number.isSafeInteger(opening) &&
    Math.abs(opening) <= 100_000_000_000
  );
}

export function openingPlan(pdf: Opening, entries: FinanceEntry[], moves: Move[], batch: ParsedMovement[]) {
  const { start, end, opening } = pdf;
  const existing = entries.filter((e) => e.category === ACCOUNT);
  const first = existing[0];
  const linked = new Set(batch.map((e) => e.matchId).filter(Boolean));
  const previous = entries.filter((e) => e.status === "pago" && !linked.has(e.id) && e.occurredOn < start);
  const transfers = moves.filter((m) => m.occurredOn < start && cashDelta(m) !== 0);
  const amount = (e: FinanceEntry) => flow(e) - pocketDelta(e);
  const balance =
    previous.reduce((n, e) => n + amount(e), 0) + transfers.reduce((n, m) => n + cashDelta(m), 0);
  const history = previous.some((e) => amount(e) !== 0) || transfers.length > 0;
  if (first && first.occurredOn > start) {
    // Earlier transactions must replace the automatic opening, never be added on top of it.
    const cutoff = first.occurredOn;
    if (!batch.some((r) => r.occurredOn < cutoff)) return { action: "keep", balance };
    const between = (d: string) => d >= start && d < cutoff;
    const bridge =
      opening +
      batch.filter((r) => between(r.occurredOn)).reduce((n, r) => n + signed(r), 0) +
      entries
        .filter((e) => between(e.occurredOn) && e.status === "pago" && !linked.has(e.id))
        .reduce((n, e) => n + amount(e), 0) +
      moves.filter((m) => between(m.occurredOn)).reduce((n, m) => n + cashDelta(m), 0);
    if (
      existing.length !== 1 ||
      first.description !== AUTO_NAME ||
      first.status !== "pago" ||
      !first.fingerprint ||
      Date.parse(cutoff) - Date.parse(end) > 86400000 ||
      bridge !== signed(first) ||
      (history && balance !== opening)
    )
      return { action: "block", balance };
    return { action: "replace", balance, remove: first.id, write: !history && opening !== 0 };
  }
  if (first || history) {
    const current =
      balance +
      existing
        .filter((e) => e.occurredOn === start && e.status === "pago")
        .reduce((n, e) => n + signed(e), 0);
    return { action: current === opening ? "keep" : "review", balance: current };
  }
  return { action: opening === 0 ? "keep" : "create", balance, write: opening !== 0 };
}
