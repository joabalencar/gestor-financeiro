"use client";

import { useMemo, useState } from "react";
import { EXPENSE_CATEGORIES } from "@/lib/categories";
import type { MonthView } from "@/lib/ledger";
import { formatBrl, parseBrlToCents } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type CategoryPanelProps = {
  view: MonthView;
  pending: boolean;
  onSaveBudget: (category: string, limitCents: number) => void;
};

export function CategoryPanel({ view, pending, onSaveBudget }: CategoryPanelProps) {
  const rows = useMemo(() => rollup(view), [view]);
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = category.trim();
    if (!trimmed) {
      setError("Informe a categoria.");
      return;
    }
    const parsed = amount.trim() === "" || amount.trim() === "0" || amount.trim() === "0,00" ? 0 : parseBrlToCents(amount);
    if (parsed == null) {
      setError("Use um valor como 900,00. Zero tira o teto.");
      return;
    }
    setError(null);
    onSaveBudget(trimmed, parsed);
    setAmount("");
  }

  return (
    <aside className="grid gap-4 rounded-2xl border border-border bg-card p-4">
      <div>
        <h2 className="font-serif text-xl text-foreground">Por categoria</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O teto é opcional. Ele mostra se o gasto do mês passou do que você separou.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma saída neste mês.</p>
      ) : (
        <ul className="grid gap-3">
          {rows.map((row) => {
            const ratio = row.limitCents && row.limitCents > 0 ? row.spentCents / row.limitCents : null;
            const over = ratio != null && ratio > 1;
            const width = ratio == null ? 0 : Math.min(100, Math.round(ratio * 100));
            return (
              <li key={row.category}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{row.category}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatBrl(row.spentCents)}
                    {row.limitCents != null ? ` / ${formatBrl(row.limitCents)}` : ""}
                  </span>
                </div>
                {row.limitCents != null ? (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className={over ? "h-full bg-expense" : "h-full bg-income"} style={{ width: `${width}%` }} />
                  </div>
                ) : null}
                {over && row.limitCents != null ? (
                  <p className="mt-1 text-xs text-expense">
                    {formatBrl(row.spentCents - row.limitCents)} acima do teto
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={save} className="grid gap-2 border-t border-border pt-4">
        <p className="text-sm font-medium">Definir teto do mês</p>
        <div className="grid gap-1.5">
          <Label htmlFor="budget-category">Categoria</Label>
          <Input
            id="budget-category"
            list="budget-categories"
            maxLength={40}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
          <datalist id="budget-categories">
            {EXPENSE_CATEGORIES.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="budget-amount">Teto</Label>
          <Input
            id="budget-amount"
            inputMode="decimal"
            placeholder="900,00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-expense">{error}</p> : null}
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Salvando…" : "Guardar teto"}
        </Button>
      </form>
    </aside>
  );
}

function rollup(view: MonthView) {
  const spent = new Map<string, number>();
  for (const entry of view.entries) {
    if (entry.kind !== "expense") continue;
    spent.set(entry.category, (spent.get(entry.category) ?? 0) + entry.amountCents);
  }
  const limits = new Map(view.budgets.map((budget) => [budget.category, budget.limitCents]));
  const names = new Set<string>([...spent.keys(), ...limits.keys()]);
  return [...names]
    .map((category) => ({
      category,
      spentCents: spent.get(category) ?? 0,
      limitCents: limits.has(category) ? (limits.get(category) ?? 0) : null,
    }))
    .sort((a, b) => b.spentCents - a.spentCents || a.category.localeCompare(b.category, "pt-BR"));
}
