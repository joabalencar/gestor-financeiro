import type { FinanceEntry } from "./finance";
export const PIG = "Meu Porquinho",
  REFUND = "Estorno / devolução",
  YIELD = "Rendimento do Porquinho",
  START = "Saldo inicial do Porquinho",
  ACCOUNT = "Saldo inicial da conta",
  ADJUST = "Correção do Porquinho";
type Row = Pick<FinanceEntry, "category" | "kind" | "amountCents">;
export function special(description: string, kind: string) {
  const text = description
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  if (/\bcdb\s+porq\s+obj\b|\bmeu porquinho\b/.test(text) && !/rendimento|imposto|iof/.test(text)) return PIG;
  if (kind === "income" && /\bestorno\b|pix enviado devolvido|devolucao de pix/.test(text)) return REFUND;
}
export function neutral(c: string) {
  return [PIG, START, ACCOUNT, ADJUST].includes(c);
}
export function signed(e: Row) {
  return (e.kind === "income" ? 1 : -1) * e.amountCents;
}
export function pocketDelta(e: Row) {
  return e.category === PIG ? -signed(e) : [START, ADJUST, YIELD].includes(e.category) ? signed(e) : 0;
}
export function incomeOf(e: Row) {
  return !neutral(e.category) && e.category !== REFUND && e.kind === "income" ? e.amountCents : 0;
}
export function expenseOf(e: Row) {
  return neutral(e.category)
    ? 0
    : e.category === REFUND
      ? -signed(e)
      : e.kind === "expense"
        ? e.amountCents
        : 0;
}
export function flow(e: Row) {
  return e.category === PIG ? 0 : signed(e);
}
export function label(e: Row) {
  if (e.category === PIG) return e.kind === "income" ? "Resgate" : "Aplicação";
  if (neutral(e.category)) return "Ajuste";
  if (e.category === REFUND) return "Estorno";
  return e.kind === "income" ? "Receita" : "Despesa";
}
