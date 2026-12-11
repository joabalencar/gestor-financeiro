"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  History,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { InsightPanel } from "@/components/insight-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { categoriesFor, categoryColor } from "@/lib/categories";
import {
  buildMonthlyLedger,
  DEFAULT_SETTINGS,
  maskBrlInput,
  type AccumulateSettings,
  type FinanceEntry,
  type TxKind,
  type TxStatus,
} from "@/lib/finance";
import { centsToInput, formatBrl, parseBrlToCents } from "@/lib/money";
import { currentMonthKey } from "@/lib/months";

type Book = {
  viewerName: string;
  simulated: boolean;
  hasSamples: boolean;
  entries: FinanceEntry[];
  budgets: { category: string; limitCents: number }[];
  settings: AccumulateSettings;
};

type SortField = "date" | "amount";
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const fieldClass = "field-sizing-fixed w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:bg-white";

export function FinanceApp() {
  const today = currentMonthKey();
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [month, setMonth] = useState(today.slice(5, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [settings, setSettings] = useState<AccumulateSettings>(DEFAULT_SETTINGS);
  const [tab, setTab] = useState<"evolution" | "categories" | "budgets">("evolution");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sort, setSort] = useState<{ field: SortField; direction: "asc" | "desc" }>({ field: "date", direction: "desc" });
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<FinanceEntry | null>(null);
  const [confirm, setConfirm] = useState<"clear" | "reset" | null>(null);
  const [draft, setDraft] = useState(emptyDraft(today));

  function reload() {
    setReloadKey((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    let ignore = false;
    fetch("/api/book", { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as Book | { error?: string } | null;
        if (!response.ok) throw new Error(response.status === 401 ? "auth" : "fail");
        return body as Book;
      })
      .then((payload) => {
        if (ignore) return;
        setBook(payload);
        setSettings(payload.settings);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (ignore || (reason instanceof DOMException && reason.name === "AbortError")) return;
        setError(reason instanceof Error && reason.message === "auth" ? "Entre com a sua conta para ver o gestor." : "Não foi possível abrir a planilha.");
      });
    return () => {
      ignore = true;
      controller.abort();
    };
  }, [reloadKey]);

  const selectedYm = month === "ALL" ? "ALL" : `${year}-${month}`;
  const entries = useMemo(() => book?.entries ?? [], [book]);
  const budgetMap = useMemo(() => Object.fromEntries((book?.budgets ?? []).map((item) => [item.category, item.limitCents])), [book]);
  const ledger = useMemo(() => buildMonthlyLedger(entries, settings, selectedYm), [entries, settings, selectedYm]);
  const years = useMemo(() => {
    const set = new Set(["2025", "2026", "2027", "2028", year]);
    for (const entry of entries) set.add(entry.occurredOn.slice(0, 4));
    return [...set].sort();
  }, [entries, year]);

  async function saveSettings(next: AccumulateSettings) {
    setSettings(next);
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    if (!response.ok) {
      toast.error("Não foi possível salvar a regra de acúmulo.");
      reload();
    }
  }

  async function submitEntry(event: FormEvent) {
    event.preventDefault();
    const amountCents = parseBrlToCents(draft.amount);
    if (!draft.description.trim() || !draft.occurredOn || amountCents == null) {
      toast.error("Preencha descrição, data e um valor maior que zero.");
      return;
    }
    setPending(true);
    try {
      const payload = {
        kind: draft.kind,
        description: draft.description.trim(),
        category: draft.category,
        occurredOn: draft.occurredOn,
        amountCents,
        status: draft.status,
        repeatCount: editing ? 1 : Number(draft.repeat),
      };
      const response = await fetch(editing ? `/api/entries/${editing.id}` : "/api/entries", {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error || "Não foi possível salvar.");
      toast.success(editing ? "Lançamento atualizado." : Number(draft.repeat) > 1 ? `${draft.repeat} lançamentos criados nos próximos meses.` : "Lançamento adicionado à planilha.");
      setEditing(null);
      setDraft(emptyDraft(selectedYm === "ALL" ? today : `${selectedYm}-11`));
      reload();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível salvar.");
    } finally {
      setPending(false);
    }
  }

  async function toggleStatus(entry: FinanceEntry) {
    const status: TxStatus = entry.status === "pago" ? "pendente" : "pago";
    const response = await fetch(`/api/entries/${entry.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...entry, status, amountCents: entry.amountCents }),
    });
    if (!response.ok) toast.error("Não foi possível mudar o status.");
    else {
      toast.success(status === "pago" ? "Marcado como pago." : "Marcado como pendente.");
      reload();
    }
  }

  async function removeEntry(id: string) {
    const response = await fetch(`/api/entries/${id}`, { method: "DELETE" });
    if (!response.ok) toast.error("Não foi possível excluir.");
    else {
      toast.success("Lançamento excluído.");
      reload();
    }
  }

  async function saveBudget(category: string, limitCents: number) {
    const response = await fetch("/api/budgets", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ category, limitCents, month: "mensal" }),
    });
    if (!response.ok) toast.error("Não foi possível salvar a meta.");
    else {
      toast.success(`Meta de ${category} salva.`);
      reload();
    }
  }

  async function clearAll() {
    setPending(true);
    const response = await fetch("/api/book", { method: "DELETE" });
    setPending(false);
    setConfirm(null);
    if (!response.ok) toast.error("Não foi possível zerar a planilha.");
    else {
      toast.success("Planilha zerada.");
      reload();
    }
  }

  async function restore() {
    setPending(true);
    const response = await fetch("/api/examples", { method: "POST" });
    setPending(false);
    setConfirm(null);
    if (!response.ok) toast.error("Não foi possível restaurar os exemplos.");
    else {
      setMonth("12");
      setYear("2026");
      toast.success("Exemplos restaurados, de outubro a dezembro de 2026.");
      reload();
    }
  }

  function exportCsv() {
    const list = filtered;
    if (list.length === 0) {
      toast.error("Nenhum lançamento no período para exportar.");
      return;
    }
    const rows = list.map((entry) => [entry.occurredOn.split("-").reverse().join("/"), csv(entry.description), csv(entry.category), entry.kind === "income" ? "Receita" : "Despesa", entry.status === "pago" ? "Pago/Recebido" : "Pendente", ((entry.kind === "expense" ? -entry.amountCents : entry.amountCents) / 100).toFixed(2).replace(".", ",")].join(";"));
    download(`\uFEFF${["Data;Descrição;Categoria;Tipo;Status;Valor (R$)", ...rows].join("\r\n")}`, `planilha_financeira_${selectedYm === "ALL" ? "geral" : selectedYm}.csv`, "text/csv;charset=utf-8");
    toast.success("CSV exportado.");
  }

  function exportJson() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      transactions: entries.map((entry) => ({
        type: entry.kind === "income" ? "receita" : "despesa",
        date: entry.occurredOn,
        description: entry.description,
        category: entry.category,
        status: entry.status,
        amount: entry.amountCents / 100,
      })),
      budgets: Object.fromEntries(Object.entries(budgetMap).map(([category, cents]) => [category, cents / 100])),
      accumulateSettings: settings,
    };
    download(JSON.stringify(payload, null, 2), `backup_gestor_financeiro_${new Date().toISOString().slice(0, 10)}.json`, "application/json");
    toast.success("Backup JSON baixado.");
  }

  async function importJson(file: File) {
    const text = await file.text();
    const response = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: text });
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) toast.error(body?.error || "Arquivo JSON inválido.");
    else {
      toast.success("Backup JSON importado.");
      reload();
    }
  }

  function stepMonth(delta: number) {
    if (month === "ALL") {
      setMonth("12");
      setYear("2026");
      return;
    }
    let nextMonth = Number(month) + delta;
    let nextYear = Number(year);
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    } else if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    setMonth(String(nextMonth).padStart(2, "0"));
    setYear(String(nextYear));
  }

  const filtered = entries.filter((entry) => {
    if (selectedYm !== "ALL" && !entry.occurredOn.startsWith(selectedYm)) return false;
    if (search && !entry.description.toLowerCase().includes(search.toLowerCase())) return false;
    if (typeFilter !== "ALL" && entry.kind !== typeFilter) return false;
    if (categoryFilter !== "ALL" && entry.category !== categoryFilter) return false;
    if (statusFilter !== "ALL" && entry.status !== statusFilter) return false;
    return true;
  }).sort((a, b) => {
    const compared = sort.field === "date" ? a.occurredOn.localeCompare(b.occurredOn) : a.amountCents - b.amountCents;
    return sort.direction === "asc" ? compared : -compared;
  });

  const kpis = kpiFor(ledger, selectedYm, settings);
  const categories = [...new Set([...categoriesFor("income"), ...categoriesFor("expense")])];

  if (!book && !error) {
    return <main className="mx-auto max-w-7xl px-4 py-16 text-sm text-slate-500">Abrindo a planilha…</main>;
  }
  if (!book && error) {
    return (
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-16">
        <h1 className="text-2xl font-bold">Gestor Financeiro Pessoal</h1>
        <p className="text-slate-600">{error}</p>
        <Button type="button" className="w-fit" onClick={reload}>Tentar de novo</Button>
      </main>
    );
  }

  const footIncome = filtered.filter((entry) => entry.kind === "income").reduce((sum, entry) => sum + entry.amountCents, 0);
  const footExpense = filtered.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amountCents, 0);

  return (
    <div className="min-h-full bg-slate-50 text-slate-800">
      {book?.hasSamples ? (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 sm:flex-row">
            <span>Dados de exemplo carregados (out–dez/2026) demonstrando o transporte do saldo positivo acumulado.</span>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirm("clear")}>Zerar planilha</Button>
          </div>
        </div>
      ) : null}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 text-white"><Wallet className="size-5" /></div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">Gestor Financeiro Pessoal</h1>
              <p className="text-xs text-slate-500">Controle mensal, planilha de lançamentos e saldo positivo acumulado{book?.simulated ? ". Prévia com usuário de exemplo." : ""}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button type="button" aria-label="Mês anterior" onClick={() => stepMonth(-1)} className="rounded-lg p-1.5 text-slate-600 hover:bg-white"><ChevronLeft className="size-4" /></button>
              <select aria-label="Selecionar mês" value={month} onChange={(event) => setMonth(event.target.value)} className="bg-transparent px-1.5 py-1 text-xs font-semibold sm:text-sm">
                <option value="ALL">Todos os períodos</option>
                {MONTHS.map((name, index) => <option key={name} value={String(index + 1).padStart(2, "0")}>{name}</option>)}
              </select>
              <select aria-label="Selecionar ano" value={year} disabled={month === "ALL"} onChange={(event) => setYear(event.target.value)} className="border-l border-slate-300 bg-transparent px-1.5 py-1 text-xs font-bold text-indigo-600 disabled:opacity-40 sm:text-sm">
                {years.map((item) => <option key={item}>{item}</option>)}
              </select>
              <button type="button" aria-label="Próximo mês" onClick={() => stepMonth(1)} className="rounded-lg p-1.5 text-slate-600 hover:bg-white"><ChevronRight className="size-4" /></button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={exportCsv}><FileSpreadsheet className="size-4 text-emerald-600" />Exportar CSV</Button>
              <Button type="button" variant="outline" size="sm" onClick={exportJson}><Download className="size-4 text-indigo-600" /><span className="hidden sm:inline">Exportar JSON</span></Button>
              <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="size-4" /><span className="hidden sm:inline">Importar JSON</span>
                <input type="file" accept="application/json,.json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importJson(file); event.target.value = ""; }} />
              </label>
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirm("reset")}><RotateCcw className="size-4" /><span className="hidden md:inline">Limpar / Resetar</span></Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6">
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5" aria-label="Resumo financeiro">
          <Kpi icon={<ArrowUpRight className="size-4" />} iconClass="bg-emerald-50 text-emerald-600" label="Entradas no mês" value={formatBrl(kpis.incomeAll)} valueClass="text-emerald-600" foot={<><span>{kpis.incomeCount} {kpis.incomeCount === 1 ? "receita" : "receitas"}</span><span>Rec: <strong>{formatBrl(kpis.incomePaid)}</strong></span></>} />
          <Kpi icon={<ArrowDownRight className="size-4" />} iconClass="bg-rose-50 text-rose-600" label="Saídas no mês" value={formatBrl(kpis.expenseAll)} valueClass="text-rose-600" foot={<><span>{kpis.committed}% da renda</span><span>Pago: <strong>{formatBrl(kpis.expensePaid)}</strong></span></>} />
          <Kpi icon={<Scale className="size-4" />} iconClass="bg-indigo-50 text-indigo-600" label="Saldo do mês" value={formatBrl(kpis.monthNet)} valueClass={kpis.monthNet > 0 ? "text-emerald-600" : kpis.monthNet < 0 ? "text-rose-600" : "text-slate-900"} foot={<span className={`rounded-md px-2 py-0.5 font-semibold ${kpis.monthNet > 0 ? "bg-emerald-50 text-emerald-700" : kpis.monthNet < 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>{kpis.monthNet > 0 ? "Superávit" : kpis.monthNet < 0 ? "Déficit" : "Neutro"}</span>} />
          <Kpi icon={<History className="size-4" />} iconClass="bg-slate-100 text-slate-600" label="Saldo positivo anterior" value={formatBrl(kpis.carried)} valueClass={kpis.carried < 0 ? "text-rose-600" : "text-slate-800"} foot={<span>{settings.enabled ? (selectedYm === "ALL" ? "Visão consolidada" : "Vindo dos meses anteriores") : "Acúmulo desativado"}</span>} />
          <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 sm:col-span-2 lg:col-span-1">
            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-900"><PiggyBank className="size-4 text-emerald-600" />Saldo positivo acumulado</span>
            <p className={`text-2xl font-extrabold tabular-nums ${kpis.accumulated < 0 ? "text-rose-600" : "text-emerald-600"}`}>{formatBrl(kpis.accumulated)}</p>
            <p className="border-t border-emerald-200 pt-2 text-[11px] font-semibold text-emerald-800">{kpis.delta >= 0 ? "+" : ""}{formatBrl(kpis.delta)} no mês</p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex items-center gap-3">
              <button type="button" role="switch" aria-checked={settings.enabled} onClick={() => void saveSettings({ ...settings, enabled: !settings.enabled })} className={`relative h-6 w-11 rounded-full ${settings.enabled ? "bg-emerald-500" : "bg-slate-300"}`}>
                <span className={`absolute top-0.5 size-5 rounded-full bg-white transition ${settings.enabled ? "left-5" : "left-0.5"}`} />
              </button>
              <span className="text-sm font-semibold">Ativar acúmulo automático entre meses</span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${settings.enabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-500"}`}>{settings.enabled ? "Ativo" : "Desativado"}</span>
            </div>
            <div className={`flex min-w-0 flex-col gap-2 sm:flex-row ${settings.enabled ? "" : "pointer-events-none opacity-45"}`}>
              <select aria-label="Regra de acúmulo" value={settings.mode} onChange={(event) => void saveSettings({ ...settings, mode: event.target.value as AccumulateSettings["mode"] })} className={fieldClass}>
                <option value="positive_only">Acumular apenas meses positivos (reserva)</option>
                <option value="continuous_net">Saldo líquido contínuo (positivo − negativo)</option>
              </select>
              <select aria-label="Status considerado" value={settings.scope} onChange={(event) => void saveSettings({ ...settings, scope: event.target.value as AccumulateSettings["scope"] })} className={fieldClass}>
                <option value="all">Todos os lançamentos (pagos + pendentes)</option>
                <option value="paid_only">Somente pagos / recebidos</option>
              </select>
            </div>
          </div>
        </section>

        <section className="grid min-w-0 items-start gap-5 lg:grid-cols-12">
          <form onSubmit={submitEntry} className="min-w-0 space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 xl:col-span-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-bold">{editing ? "Editar lançamento" : "Novo lançamento"}</h2>
              {editing ? <button type="button" className="text-xs font-semibold text-slate-500 underline" onClick={() => { setEditing(null); setDraft(emptyDraft(selectedYm === "ALL" ? today : `${selectedYm}-11`)); }}>Cancelar edição</button> : null}
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button type="button" onClick={() => setDraft({ ...draft, kind: "income", category: categoriesFor("income")[0] })} className={`rounded-lg py-2 text-xs font-bold ${draft.kind === "income" ? "bg-emerald-500 text-white" : "text-slate-600"}`}>+ Receita (entrada)</button>
              <button type="button" onClick={() => setDraft({ ...draft, kind: "expense", category: categoriesFor("expense")[0] })} className={`rounded-lg py-2 text-xs font-bold ${draft.kind === "expense" ? "bg-rose-500 text-white" : "text-slate-600"}`}>− Despesa (saída)</button>
            </div>
            <label className="block text-xs font-semibold text-slate-600">Descrição<input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} maxLength={80} required placeholder="Ex: Salário, plantão, aluguel" className={`${fieldClass} mt-1`} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Valor (R$)<input value={draft.amount} inputMode="decimal" onChange={(event) => setDraft({ ...draft, amount: maskBrlInput(event.target.value) })} placeholder="0,00" required className={`${fieldClass} mt-1 font-mono font-bold`} /></label>
              <label className="text-xs font-semibold text-slate-600">Data<input type="date" required value={draft.occurredOn} onChange={(event) => setDraft({ ...draft, occurredOn: event.target.value })} className={`${fieldClass} mt-1`} /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Categoria<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} className={`${fieldClass} mt-1`}>{categoriesFor(draft.kind).map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-600">Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as TxStatus })} className={`${fieldClass} mt-1`}><option value="pago">Pago / Recebido</option><option value="pendente">Pendente</option></select></label>
            </div>
            {editing ? null : (
              <label className="block text-xs font-semibold text-slate-600">Repetir nos próximos meses
                <select value={draft.repeat} onChange={(event) => setDraft({ ...draft, repeat: event.target.value })} className={`${fieldClass} mt-1`}>
                  <option value="1">Não repetir (apenas este lançamento)</option>
                  {[2, 3, 4, 5, 6, 9, 12].map((count) => <option key={count} value={count}>Repetir por {count} meses{count === 12 ? " (1 ano)" : ""}</option>)}
                </select>
              </label>
            )}
            <Button type="submit" disabled={pending} className="w-full bg-indigo-600 text-white hover:bg-indigo-700"><Plus className="size-4" />{editing ? "Salvar alterações" : "Adicionar lançamento"}</Button>
          </form>
          <div className="min-w-0 lg:col-span-7 xl:col-span-8">
            <InsightPanel
              tab={tab}
              onTab={setTab}
              ledger={ledger}
              selectedYm={selectedYm}
              entries={entries}
              budgets={budgetMap}
              ruleLabel={!settings.enabled ? "Acúmulo desativado" : settings.mode === "positive_only" ? "Reserva positiva ativa" : "Saldo líquido contínuo"}
              onPickMonth={(ym) => { setYear(ym.slice(0, 4)); setMonth(ym.slice(5, 7)); }}
              onBudget={saveBudget}
            />
          </div>
        </section>

        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-label="Planilha de lançamentos">
          <div className="space-y-3 border-b border-slate-200 p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h2 className="text-sm font-bold sm:text-base">Planilha de lançamentos — <span className="text-indigo-600">{periodLabel(selectedYm)}</span> <span className="ml-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">{filtered.length} {filtered.length === 1 ? "item" : "itens"}</span></h2>
              <p className="text-xs text-slate-500">Clique no status para alternar pago e pendente.</p>
            </div>
            <div className="grid gap-2 lg:grid-cols-12">
              <div className="relative lg:col-span-4">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por descrição..." className={`${fieldClass} pl-9`} />
              </div>
              <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className={`${fieldClass} lg:col-span-2`}><option value="ALL">Todos os tipos</option><option value="income">Receitas (+)</option><option value="expense">Despesas (−)</option></select>
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={`${fieldClass} lg:col-span-3`}><option value="ALL">Todas as categorias</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
              <div className="flex gap-2 lg:col-span-3">
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={fieldClass}><option value="ALL">Todos os status</option><option value="pago">Pagos / recebidos</option><option value="pendente">Pendentes</option></select>
                <Button type="button" variant="outline" size="icon" aria-label="Limpar filtros" onClick={() => { setSearch(""); setTypeFilter("ALL"); setCategoryFilter("ALL"); setStatusFilter("ALL"); }}>×</Button>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-100 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3"><button type="button" onClick={() => toggleSort(sort, setSort, "date")}>Data</button></th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right"><button type="button" onClick={() => toggleSort(sort, setSort, "amount")}>Valor (R$)</button></th>
                  <th className="px-4 py-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400">Nenhum lançamento encontrado para este período ou filtro.</td></tr>
                ) : filtered.map((entry) => {
                  const paid = entry.status === "pago";
                  const income = entry.kind === "income";
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-500">{entry.occurredOn.split("-").reverse().join("/")}</td>
                      <td className="px-4 py-3 font-medium">{entry.description}</td>
                      <td className="px-4 py-3"><span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs"><span className="size-2 rounded-full" style={{ backgroundColor: categoryColor(entry.category) }} />{entry.category}</span></td>
                      <td className="px-4 py-3"><span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${income ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>{income ? "Receita" : "Despesa"}</span></td>
                      <td className="px-4 py-3"><button type="button" onClick={() => void toggleStatus(entry)} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${paid ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>{paid ? (income ? "Recebido" : "Pago") : "Pendente"}</button></td>
                      <td className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${income ? "text-emerald-600" : "text-rose-600"}`}>{income ? "+" : "−"} {formatBrl(entry.amountCents)}</td>
                      <td className="px-4 py-3 text-center">
                        <button type="button" aria-label={`Editar ${entry.description}`} className="p-1.5 text-slate-400 hover:text-indigo-600" onClick={() => { setEditing(entry); setDraft({ kind: entry.kind, description: entry.description, category: entry.category, occurredOn: entry.occurredOn, amount: centsToInput(entry.amountCents), status: entry.status, repeat: "1" }); }}><Pencil className="size-4" /></button>
                        <button type="button" aria-label={`Excluir ${entry.description}`} className="p-1.5 text-slate-400 hover:text-rose-600" onClick={() => void removeEntry(entry.id)}><Trash2 className="size-4" /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs sm:text-sm">
                <tr>
                  <td colSpan={7} className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3 tabular-nums">
                      <span>Entradas filtradas: <strong className="text-emerald-600">{formatBrl(footIncome)}</strong></span>
                      <span>Saídas filtradas: <strong className="text-rose-600">{formatBrl(footExpense)}</strong></span>
                      <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5">Saldo do filtro: <strong className={footIncome - footExpense >= 0 ? "text-emerald-600" : "text-rose-600"}>{formatBrl(footIncome - footExpense)}</strong></span>
                    </div>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </main>

      <Dialog open={confirm != null} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "clear" ? "Zerar planilha financeira?" : "Limpar dados ou restaurar exemplos"}</DialogTitle>
            <DialogDescription>
              {confirm === "clear"
                ? "Todos os lançamentos e metas serão apagados para você começar do zero."
                : "Apague os lançamentos ou restaure a demonstração de outubro a dezembro de 2026."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>Cancelar</Button>
            {confirm === "reset" ? <Button type="button" variant="outline" disabled={pending} onClick={() => void restore()}>Restaurar exemplos</Button> : null}
            <Button type="button" variant="destructive" className="bg-rose-600! text-white! hover:bg-rose-700!" disabled={pending} onClick={() => void clearAll()}>Zerar tudo</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Kpi({ label, value, valueClass, icon, iconClass, foot }: { label: string; value: string; valueClass: string; icon: ReactNode; iconClass: string; foot: ReactNode }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        <span className={`flex size-8 items-center justify-center rounded-lg ${iconClass}`}>{icon}</span>
      </div>
      <p className={`text-xl font-bold tabular-nums ${valueClass}`}>{value}</p>
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">{foot}</div>
    </div>
  );
}

function kpiFor(ledger: ReturnType<typeof buildMonthlyLedger>, selectedYm: string, settings: AccumulateSettings) {
  let incomeAll = 0, incomePaid = 0, incomeCount = 0, expenseAll = 0, expensePaid = 0, monthNet = 0, carried = 0, accumulated = 0, previous = 0;
  if (selectedYm === "ALL") {
    for (const row of ledger) {
      incomeAll += row.incomeAll;
      incomePaid += row.incomePaid;
      incomeCount += row.incomeCount;
      expenseAll += row.expenseAll;
      expensePaid += row.expensePaid;
    }
    monthNet = settings.scope === "paid_only" ? incomePaid - expensePaid : incomeAll - expenseAll;
    accumulated = ledger.at(-1)?.accumulatedBalance ?? 0;
    previous = ledger.length > 1 ? ledger[ledger.length - 2].accumulatedBalance : 0;
  } else {
    const index = ledger.findIndex((row) => row.ym === selectedYm);
    if (index !== -1) {
      const current = ledger[index];
      incomeAll = current.incomeAll;
      incomePaid = current.incomePaid;
      incomeCount = current.incomeCount;
      expenseAll = current.expenseAll;
      expensePaid = current.expensePaid;
      monthNet = current.netEffective;
      carried = current.carriedBalance;
      accumulated = current.accumulatedBalance;
      previous = index > 0 ? ledger[index - 1].accumulatedBalance : 0;
    }
  }
  return { incomeAll, incomePaid, incomeCount, expenseAll, expensePaid, monthNet, carried, accumulated, delta: accumulated - previous, committed: incomeAll > 0 ? Math.round((expenseAll / incomeAll) * 100) : 0 };
}

function emptyDraft(date: string) {
  return { kind: "expense" as TxKind, description: "", category: categoriesFor("expense")[0], occurredOn: date.length === 7 ? `${date}-11` : date, amount: "", status: "pago" as TxStatus, repeat: "1" };
}

function periodLabel(ym: string): string {
  if (ym === "ALL") return "Todos os períodos";
  const [year, month] = ym.split("-");
  return `${MONTHS[Number(month) - 1]}/${year}`;
}

function toggleSort(sort: { field: SortField; direction: "asc" | "desc" }, setSort: (value: { field: SortField; direction: "asc" | "desc" }) => void, field: SortField) {
  if (sort.field === field) setSort({ field, direction: sort.direction === "asc" ? "desc" : "asc" });
  else setSort({ field, direction: "desc" });
}

function csv(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
