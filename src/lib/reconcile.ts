import type { FinanceEntry } from "./finance";
import type { ParsedMovement } from "./statement";
import { neutral, REFUND, PIG } from "./pocket";
import { categoriesFor } from "./categories";
const clean = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function reconcile(rows: (ParsedMovement & { duplicate: boolean })[], entries: FinanceEntry[]) {
  const reserved = new Set<string>();
  const history = new Map<string, Set<string>>();
  const key = (kind: string, desc: string) => kind + ":" + clean(desc);
  const candidates = new Map<string, FinanceEntry[]>();
  for (const e of entries) {
    if (e.sample) continue;
    const id = e.kind + ":" + e.amountCents;
    const list = candidates.get(id) ?? [];
    list.push(e);
    candidates.set(id, list);
    if (
      !e.fingerprint ||
      neutral(e.category) ||
      e.category === REFUND ||
      !categoriesFor(e.kind).includes(e.category)
    )
      continue;
    const k = key(e.kind, e.description);
    const cats = history.get(k) ?? new Set<string>();
    cats.add(e.category);
    history.set(k, cats);
  }
  return rows.map((row) => {
    const k = key(row.kind, row.description);
    const learned = history.get(k);
    const category =
      learned?.size === 1 && row.category === "Outros" && clean(row.description).length > 12
        ? [...learned][0]
        : row.category;
    const possible = (candidates.get(row.kind + ":" + row.amountCents) ?? []).filter(
      (e) => Math.abs(Date.parse(e.occurredOn) - Date.parse(row.occurredOn)) <= 7 * 86400000,
    );
    const same = (e: FinanceEntry) =>
      clean(e.description) === clean(row.description) || (row.category === PIG && e.category === PIG);
    const duplicate = row.duplicate;
    const suspect =
      !duplicate &&
      possible.some(
        (e) => e.status === "pago" && e.occurredOn === row.occurredOn && (same(e) || !!e.fingerprint),
      );
    const options = possible.filter(
      (e) =>
        !e.fingerprint &&
        (!neutral(category) && category !== REFUND
          ? !neutral(e.category) && e.category !== REFUND
          : e.category === category),
    );
    const strong = options.filter(
      (e) =>
        same(e) ||
        clean(e.description.replace(/\s*\(\d+\/\d+\)$/, "")) === clean(row.description) ||
        (category === "Salário" && e.category === "Salário" && e.status === "pendente"),
    );
    const target = !duplicate && strong.length === 1 && !reserved.has(strong[0].id) ? strong[0] : undefined;
    if (target) reserved.add(target.id);
    return {
      ...row,
      category,
      duplicate,
      options,
      matchId: target?.id,
      selected: !duplicate && (!suspect || !!target),
      suspect,
      learned: category !== row.category,
    };
  });
}
