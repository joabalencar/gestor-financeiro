"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AccumulatedBalance } from "@/components/accumulated-balance";
import { CategoryPanel } from "@/components/category-panel";
import { EntryForm, type EntryDraft } from "@/components/entry-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { EntryInput, EntryRow, MonthView } from "@/lib/ledger";
import { formatBrl } from "@/lib/money";
import { currentMonthKey, formatMonthLabel, shiftMonth, shortMonth } from "@/lib/months";

type Filter = "all" | "income" | "expense";
type Mode = "month" | "balance";

export function LedgerApp() {
  const [month, setMonth] = useState(currentMonthKey);
  const [view, setView] = useState<MonthView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [mode, setMode] = useState<Mode>("month");
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<EntryRow | null>(null);
  const [removing, setRemoving] = useState<EntryRow | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let ignore = false;
    fetch(`/api/month?month=${month}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as MonthView | { error?: string } | null;
        if (!response.ok) {
          throw new Error(response.status === 401 ? "auth" : body && "error" in body && body.error ? body.error : "fail");
        }
        return body as MonthView;
      })
      .then((payload) => {
        if (ignore) return;
        setView(payload);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (ignore || (reason instanceof DOMException && reason.name === "AbortError")) return;
        const message =
          reason instanceof Error && reason.message === "auth"
            ? "Entre com a sua conta para ver o gestor financeiro."
            : "Não foi possível abrir o mês. Tente de novo.";
        setError(message);
      });
    return () => {
      ignore = true;
      controller.abort();
    };
  }, [month, reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  async function createEntry(input: EntryInput) {
    await mutate("/api/entries", "POST", input, "Lançamento anotado.", input.occurredOn);
  }

  async function saveEdit(input: EntryInput) {
    if (!editing) return;
    await mutate(`/api/entries/${editing.id}`, "PATCH", input, "Lançamento atualizado.", input.occurredOn);
    setEditing(null);
  }

  async function confirmDelete() {
    if (!removing) return;
    setPending(true);
    try {
      const response = await fetch(`/api/entries/${removing.id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Não foi possível apagar.");
      toast.success("Lançamento apagado.");
      setRemoving(null);
      reload();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível apagar.");
    } finally {
      setPending(false);
    }
  }

  async function saveBudget(category: string, limitCents: number) {
    if (!month) return;
    setPending(true);
    try {
      const response = await fetch("/api/budgets", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ month, category, limitCents }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Não foi possível salvar o teto.");
      toast.success(limitCents === 0 ? "Teto removido." : "Teto guardado.");
      reload();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível salvar o teto.");
    } finally {
      setPending(false);
    }
  }

  async function clearSamples() {
    setPending(true);
    try {
      const response = await fetch("/api/samples", { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Não foi possível apagar os exemplos.");
      toast.success("Exemplos apagados. O mês é seu.");
      reload();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível apagar os exemplos.");
    } finally {
      setPending(false);
    }
  }

  async function mutate(url: string, method: string, input: EntryInput, success: string, occurredOn: string) {
    setPending(true);
    try {
      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Não foi possível salvar.");
      toast.success(success);
      const target = occurredOn.slice(0, 7);
      if (month && target !== month) {
        toast(`A data cai em ${formatMonthLabel(target)}.`);
        setMonth(target);
      } else {
        reload();
      }
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    } finally {
      setPending(false);
    }
  }

  if (!view && !error) {
    return <LedgerSkeleton />;
  }

  if (!view && error) {
    return (
      <main className="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-4 px-4 py-16">
        <h1 className="font-serif text-4xl">Gestor Financeiro Pessoal</h1>
        <p className="text-muted-foreground">{error}</p>
        <Button type="button" className="w-fit" onClick={reload}>
          Tentar de novo
        </Button>
      </main>
    );
  }

  if (!view) return <LedgerSkeleton />;

  return (
    <Book
      view={view}
      notice={error}
      month={month}
      filter={filter}
      mode={mode}
      onMode={setMode}
      pending={pending}
      editing={editing}
      removing={removing}
      onMonth={setMonth}
      onFilter={setFilter}
      onCreate={createEntry}
      onEdit={saveEdit}
      onAskEdit={setEditing}
      onAskRemove={setRemoving}
      onCloseEdit={() => setEditing(null)}
      onCloseRemove={() => setRemoving(null)}
      onDelete={confirmDelete}
      onBudget={saveBudget}
      onClearSamples={clearSamples}
      onExport={() => downloadCsv(view)}
    />
  );
}

function Book({
  view,
  notice,
  month,
  filter,
  mode,
  pending,
  editing,
  removing,
  onMonth,
  onFilter,
  onMode,
  onCreate,
  onEdit,
  onAskEdit,
  onAskRemove,
  onCloseEdit,
  onCloseRemove,
  onDelete,
  onBudget,
  onClearSamples,
  onExport,
}: {
  view: MonthView;
  notice: string | null;
  month: string;
  filter: Filter;
  mode: Mode;
  pending: boolean;
  editing: EntryRow | null;
  removing: EntryRow | null;
  onMonth: (month: string) => void;
  onFilter: (filter: Filter) => void;
  onMode: (mode: Mode) => void;
  onCreate: (input: EntryInput) => void;
  onEdit: (input: EntryInput) => void;
  onAskEdit: (entry: EntryRow) => void;
  onAskRemove: (entry: EntryRow) => void;
  onCloseEdit: () => void;
  onCloseRemove: () => void;
  onDelete: () => void;
  onBudget: (category: string, limitCents: number) => void;
  onClearSamples: () => void;
  onExport: () => void;
}) {
  const totals = useMemo(() => summarize(view), [view]);
  const updating = view.month !== month;
  const visible = view.entries.filter((entry) => filter === "all" || entry.kind === filter);
  const yearMax = Math.max(...view.year.map((item) => item.incomeCents + item.expenseCents), 1);
  const label = formatMonthLabel(month);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8" aria-busy={updating}>
      <header className="flex flex-col gap-4 border-y-2 border-foreground/80 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.22em] text-muted-foreground uppercase">Conta do mês</p>
          <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">Gestor Financeiro Pessoal</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Anote o que entrou e o que saiu. O saldo do mês fica na planilha, e o que sobra vai formando o saldo acumulado.
            {view.viewerName ? ` Conta de ${view.viewerName}.` : ""}
            {view.simulated ? " Esta prévia usa um usuário de exemplo, só neste computador." : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Mês anterior" onClick={() => onMonth(shiftMonth(month, -1))}>
            ‹
          </Button>
          <p className="min-w-40 text-center font-serif text-lg">{titleMonth(label)}</p>
          <Button type="button" variant="outline" size="icon" aria-label="Próximo mês" onClick={() => onMonth(shiftMonth(month, 1))}>
            ›
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="O que ver">
        <Button type="button" variant={mode === "month" ? "default" : "outline"} aria-pressed={mode === "month"} onClick={() => onMode("month")}>
          Planilha do mês
        </Button>
        <Button type="button" variant={mode === "balance" ? "default" : "outline"} aria-pressed={mode === "balance"} onClick={() => onMode("balance")}>
          Saldo acumulado
        </Button>
      </div>

      {notice ? <p className="text-sm text-expense">{notice}</p> : null}
      {view.hasSamples ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            Os números abaixo são de exemplo, para o mês não abrir em branco. Apague quando for lançar os seus.
          </p>
          <Button type="button" variant="outline" disabled={pending} onClick={onClearSamples}>
            Apagar exemplos
          </Button>
        </div>
      ) : null}

      {mode === "balance" ? <AccumulatedBalance history={view.history ?? []} month={month} /> : null}

      {mode === "month" ? (
      <>
      <section className="grid gap-3" aria-label="Resumo do mês">
        <p className="text-base text-foreground">{totals.sentence}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Entrou" value={formatBrl(totals.income)} tone="income" />
          <Stat label="Saiu" value={formatBrl(totals.expense)} tone="expense" />
          <Stat label="Saldo do mês" value={formatBrl(totals.net)} tone={totals.net < 0 ? "expense" : "income"} />
          <button type="button" onClick={() => onMode("balance")} className="rounded-2xl border border-border bg-card px-4 py-3 text-left outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">Saldo acumulado</p>
            <p className={`mt-1 font-serif text-3xl tabular-nums ${totals.accumulated < 0 ? "text-expense" : "text-income"}`}>{formatBrl(totals.accumulated)}</p>
          </button>
        </div>
        <div>
          <div className="mb-1 text-xs text-muted-foreground">
            <span>{totals.ratioLabel}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full bg-expense" style={{ width: `${totals.bar}%` }} />
          </div>
        </div>
      </section>

      <section aria-label="Ano">
        <div className="grid grid-cols-12 gap-1">
          {view.year.map((item) => {
            const height = Math.round(((item.incomeCents + item.expenseCents) / yearMax) * 100);
            const selected = item.month === month;
            return (
              <button
                key={item.month}
                type="button"
                onClick={() => onMonth(item.month)}
                aria-label={formatMonthLabel(item.month)}
                aria-current={selected ? "true" : undefined}
                className={`flex h-20 flex-col items-center justify-end gap-1 rounded-md px-0.5 pb-1 ${selected ? "bg-foreground text-background" : "hover:bg-muted"}`}
              >
                <span className="flex w-full flex-1 items-end">
                  <span className="flex h-full w-full items-end gap-0.5">
                    <span
                      className={selected ? "w-1/2 rounded-sm bg-background/80" : "w-1/2 rounded-sm bg-income/80"}
                      style={{ height: `${item.incomeCents === 0 ? 0 : Math.max(8, Math.round((item.incomeCents / yearMax) * 100))}%` }}
                    />
                    <span
                      className={selected ? "w-1/2 rounded-sm bg-background/45" : "w-1/2 rounded-sm bg-expense/80"}
                      style={{ height: `${item.expenseCents === 0 ? 0 : Math.max(8, Math.round((item.expenseCents / yearMax) * 100))}%` }}
                    />
                  </span>
                </span>
                <span className="text-[10px] font-medium">{shortMonth(item.month)}</span>
                <span className="sr-only">{height}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Cada mês do ano: barra verde é entrada, barra terracota é saída.</p>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="grid gap-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-serif text-xl">Nova linha</h2>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">Valor com vírgula, como 1.850,00. A linha aparece no mês da data.</p>
            <EntryForm idPrefix="new" month={month} submitLabel="Lançar" pending={pending} onSubmit={onCreate} />
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-serif text-xl">{titleMonth(label)}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <FilterButton current={filter} value="all" onFilter={onFilter} label="Tudo" />
                <FilterButton current={filter} value="income" onFilter={onFilter} label="Entradas" />
                <FilterButton current={filter} value="expense" onFilter={onFilter} label="Saídas" />
                <Button type="button" variant="outline" size="sm" onClick={onExport} disabled={view.entries.length === 0}>
                  Baixar planilha
                </Button>
              </div>
            </div>
            {visible.length === 0 ? (
              <p className="px-4 py-10 text-sm text-muted-foreground">
                {view.entries.length === 0
                  ? "Nada lançado neste mês. A primeira linha pode ser o salário, o aluguel ou o mercado."
                  : "Nenhum lançamento com esse filtro."}
              </p>
            ) : (
              <>
                <ul className="divide-y divide-border md:hidden">
                  {visible.map((entry) => (
                    <li key={entry.id} className="grid gap-2 px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{entry.description}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDay(entry.occurredOn)} · {entry.category}
                          </p>
                        </div>
                        <p className={`font-serif text-lg tabular-nums ${entry.kind === "income" ? "text-income" : "text-expense"}`}>
                          {entry.kind === "income" ? "+" : "−"}
                          {formatBrl(entry.amountCents)}
                        </p>
                      </div>
                      <RowActions entry={entry} onEdit={onAskEdit} onRemove={onAskRemove} />
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Lançamentos de {label}</caption>
                    <thead className="text-left text-xs tracking-wide text-muted-foreground uppercase">
                      <tr className="border-b border-border">
                        <th className="px-4 py-2 font-medium">Data</th>
                        <th className="px-4 py-2 font-medium">Descrição</th>
                        <th className="px-4 py-2 font-medium">Categoria</th>
                        <th className="px-4 py-2 font-medium">Tipo</th>
                        <th className="px-4 py-2 text-right font-medium">Valor</th>
                        <th className="px-4 py-2 font-medium">
                          <span className="sr-only">Ações</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((entry) => (
                        <tr key={entry.id} className="border-b border-border/80 last:border-0">
                          <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">{formatDay(entry.occurredOn)}</td>
                          <td className="px-4 py-2.5">{entry.description}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{entry.category}</td>
                          <td className="px-4 py-2.5">{entry.kind === "income" ? "Entrada" : "Saída"}</td>
                          <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${entry.kind === "income" ? "text-income" : "text-expense"}`}>
                            {entry.kind === "income" ? "+" : "−"}
                            {formatBrl(entry.amountCents)}
                          </td>
                          <td className="px-4 py-2.5">
                            <RowActions entry={entry} onEdit={onAskEdit} onRemove={onAskRemove} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
        <CategoryPanel view={view} pending={pending} onSaveBudget={onBudget} />
      </div>
      </>
      ) : null}

      <Dialog open={editing != null} onOpenChange={(open) => { if (!open) onCloseEdit(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar lançamento</DialogTitle>
            <DialogDescription>A alteração vale para o mês da nova data.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <EntryForm
              idPrefix="edit"
              month={month}
              initial={toDraft(editing)}
              submitLabel="Salvar"
              pending={pending}
              onSubmit={onEdit}
              onCancel={onCloseEdit}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={removing != null} onOpenChange={(open) => { if (!open) onCloseRemove(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apagar lançamento</DialogTitle>
            <DialogDescription>
              {removing ? `${removing.description} sai do livro. Isso não volta.` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseRemove}>
              Manter
            </Button>
            <Button type="button" variant="destructive" className="bg-expense! text-white! hover:bg-expense/90!" disabled={pending} onClick={onDelete}>
              Apagar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "income" | "expense" }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className={`mt-1 font-serif text-3xl tabular-nums ${tone === "income" ? "text-income" : "text-expense"}`}>{value}</p>
    </div>
  );
}

function FilterButton({
  current,
  value,
  label,
  onFilter,
}: {
  current: Filter;
  value: Filter;
  label: string;
  onFilter: (filter: Filter) => void;
}) {
  return (
    <Button type="button" size="sm" variant={current === value ? "default" : "outline"} aria-pressed={current === value} onClick={() => onFilter(value)}>
      {label}
    </Button>
  );
}

function RowActions({
  entry,
  onEdit,
  onRemove,
}: {
  entry: EntryRow;
  onEdit: (entry: EntryRow) => void;
  onRemove: (entry: EntryRow) => void;
}) {
  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => onEdit(entry)}>
        Editar
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => onRemove(entry)}>
        Apagar
      </Button>
    </div>
  );
}

function LedgerSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8" aria-busy="true" aria-live="polite">
      <p className="font-serif text-4xl">Gestor Financeiro Pessoal</p>
      <p className="text-sm text-muted-foreground">Abrindo o mês…</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-24 rounded-2xl bg-muted" />
        <div className="h-24 rounded-2xl bg-muted" />
        <div className="h-24 rounded-2xl bg-muted" />
      </div>
    </main>
  );
}

function summarize(view: MonthView) {
  const income = view.entries.filter((entry) => entry.kind === "income").reduce((sum, entry) => sum + entry.amountCents, 0);
  const expense = view.entries.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amountCents, 0);
  const net = income - expense;
  const label = formatMonthLabel(view.month);
  let sentence = `Nada lançado em ${label}.`;
  if (income > 0 || expense > 0) {
    sentence =
      net >= 0
        ? `Em ${label} entrou ${formatBrl(income)} e saiu ${formatBrl(expense)}. Sobrou ${formatBrl(net)}.`
        : `Em ${label} entrou ${formatBrl(income)} e saiu ${formatBrl(expense)}. O mês fechou ${formatBrl(Math.abs(net))} no vermelho.`;
  }
  const ratio = income > 0 ? expense / income : expense > 0 ? 1 : 0;
  return {
    income,
    expense,
    net,
    accumulated: view.carriedCents + net,
    sentence,
    bar: Math.max(0, Math.min(100, Math.round(ratio * 100))),
    ratioLabel: income === 0 ? "Sem entradas neste mês" : `${Math.round(ratio * 100)}% do que entrou já saiu`,
  };
}

function toDraft(entry: EntryRow): EntryDraft {
  return {
    kind: entry.kind,
    description: entry.description,
    category: entry.category,
    occurredOn: entry.occurredOn,
    amountCents: entry.amountCents,
  };
}

function titleMonth(label: string): string {
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

function formatDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function downloadCsv(view: MonthView) {
  const header = "Data;Tipo;Descrição;Categoria;Valor";
  const lines = [...view.entries]
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
    .map((entry) => {
      const value = (entry.amountCents / 100).toFixed(2).replace(".", ",");
      const kind = entry.kind === "income" ? "Entrada" : "Saída";
      return [entry.occurredOn, kind, csvCell(entry.description), csvCell(entry.category), value].join(";");
    });
  const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gestor-financeiro-${view.month}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}
