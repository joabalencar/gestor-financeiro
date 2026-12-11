"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Info,
  Landmark,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { BankImport } from "@/components/bank-import";
import { InsightPanel } from "@/components/insight-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
const fieldClass =
  "field-sizing-fixed h-9 w-full min-w-0 max-w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-xs outline-none transition-colors placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15";
const labelClass = "block text-xs font-medium text-slate-600";
const cardClass = "min-w-0 rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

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
  const [bankOpen, setBankOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft(today));
  const fileInput = useRef<HTMLInputElement>(null);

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
      body: JSON.stringify({ ...entry, status }),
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
    if (filtered.length === 0) {
      toast.error("Nenhum lançamento no período para exportar.");
      return;
    }
    const rows = filtered.map((entry) => [entry.occurredOn.split("-").reverse().join("/"), csv(entry.description), csv(entry.category), entry.kind === "income" ? "Receita" : "Despesa", entry.status === "pago" ? "Pago/Recebido" : "Pendente", ((entry.kind === "expense" ? -entry.amountCents : entry.amountCents) / 100).toFixed(2).replace(".", ",")].join(";"));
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

  function startEdit(entry: FinanceEntry) {
    setEditing(entry);
    setDraft({ kind: entry.kind, description: entry.description, category: entry.category, occurredOn: entry.occurredOn, amount: centsToInput(entry.amountCents), status: entry.status, repeat: "1" });
    document.getElementById("novo-lancamento")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const filtered = entries
    .filter((entry) => {
      if (selectedYm !== "ALL" && !entry.occurredOn.startsWith(selectedYm)) return false;
      if (search && !entry.description.toLowerCase().includes(search.toLowerCase())) return false;
      if (typeFilter !== "ALL" && entry.kind !== typeFilter) return false;
      if (categoryFilter !== "ALL" && entry.category !== categoryFilter) return false;
      if (statusFilter !== "ALL" && entry.status !== statusFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const compared = sort.field === "date" ? a.occurredOn.localeCompare(b.occurredOn) : a.amountCents - b.amountCents;
      return sort.direction === "asc" ? compared : -compared;
    });

  const kpis = kpiFor(ledger, selectedYm, settings);
  const categories = [...new Set([...categoriesFor("income"), ...categoriesFor("expense")])];
  const hasFilters = search !== "" || typeFilter !== "ALL" || categoryFilter !== "ALL" || statusFilter !== "ALL";

  if (!book && !error) {
    return (
      <div className="min-h-full bg-slate-100">
        <TopBar />
        <main className="mx-auto max-w-7xl px-4 py-16 text-sm text-slate-500 sm:px-6">Carregando o painel…</main>
      </div>
    );
  }
  if (!book && error) {
    return (
      <div className="min-h-full bg-slate-100">
        <TopBar />
        <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-16">
          <p className="text-slate-700">{error}</p>
          <Button type="button" className="w-fit bg-blue-700 text-white hover:bg-blue-800" onClick={reload}>Tentar de novo</Button>
        </main>
      </div>
    );
  }

  const footIncome = filtered.filter((entry) => entry.kind === "income").reduce((sum, entry) => sum + entry.amountCents, 0);
  const footExpense = filtered.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amountCents, 0);
  const footNet = footIncome - footExpense;

  return (
    <div className="min-h-full bg-slate-100 text-slate-900">
      <TopBar viewer={book?.viewerName} simulated={book?.simulated} />

      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Painel financeiro</p>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">{periodLabel(selectedYm)}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-9 items-center rounded-md border border-slate-300 bg-white shadow-xs">
              <button type="button" aria-label="Mês anterior" onClick={() => stepMonth(-1)} className="flex h-full w-8 items-center justify-center border-r border-slate-200 text-slate-600 hover:bg-slate-50">
                <ChevronLeft className="size-4" />
              </button>
              <select aria-label="Selecionar mês" value={month} onChange={(event) => setMonth(event.target.value)} className="h-full bg-transparent px-2 text-sm font-medium text-slate-800 outline-none">
                <option value="ALL">Todos os períodos</option>
                {MONTHS.map((name, index) => <option key={name} value={String(index + 1).padStart(2, "0")}>{name}</option>)}
              </select>
              <select aria-label="Selecionar ano" value={year} disabled={month === "ALL"} onChange={(event) => setYear(event.target.value)} className="h-full border-l border-slate-200 bg-transparent px-2 text-sm font-medium text-slate-800 outline-none disabled:text-slate-300">
                {years.map((item) => <option key={item}>{item}</option>)}
              </select>
              <button type="button" aria-label="Próximo mês" onClick={() => stepMonth(1)} className="flex h-full w-8 items-center justify-center border-l border-slate-200 text-slate-600 hover:bg-slate-50">
                <ChevronRight className="size-4" />
              </button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" className="h-9 border-slate-300 px-3 text-slate-700" />}>
                <Download className="size-4" />Exportar<ChevronDown className="size-3.5 text-slate-400" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={exportCsv}><FileSpreadsheet className="size-4" />Planilha do período (CSV)</DropdownMenuItem>
                <DropdownMenuItem onClick={exportJson}><FileJson className="size-4" />Backup completo (JSON)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" className="h-9 border-slate-300 px-3 text-slate-700" />}>
                Dados<ChevronDown className="size-3.5 text-slate-400" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setBankOpen(true)}><Landmark className="size-4" />Importar extrato do banco</DropdownMenuItem>
                <DropdownMenuItem onClick={() => fileInput.current?.click()}><Upload className="size-4" />Importar backup JSON</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setConfirm("reset")}><RotateCcw className="size-4" />Restaurar exemplos</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setConfirm("clear")}><Trash2 className="size-4" />Zerar planilha</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importJson(file); event.target.value = ""; }} />
            <BankImport open={bankOpen} onOpenChange={setBankOpen} onImported={reload} />
          </div>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6">
        {book?.hasSamples ? (
          <div className="flex flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0 text-blue-700" />Você está vendo dados de demonstração (outubro a dezembro de 2026).</span>
            <Button type="button" variant="outline" size="sm" className="self-start border-blue-200 bg-white text-blue-800 hover:bg-blue-100 sm:self-auto" onClick={() => setConfirm("clear")}>Zerar e começar</Button>
          </div>
        ) : null}

        <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5" aria-label="Resumo financeiro">
          <Kpi label="Entradas" value={formatBrl(kpis.incomeAll)} foot={<><span>{kpis.incomeCount} {kpis.incomeCount === 1 ? "receita" : "receitas"}</span><span>Recebido {formatBrl(kpis.incomePaid)}</span></>} accent="bg-emerald-600" />
          <Kpi label="Saídas" value={formatBrl(kpis.expenseAll)} foot={<><span>{kpis.committed}% da receita</span><span>Pago {formatBrl(kpis.expensePaid)}</span></>} accent="bg-red-600" />
          <Kpi
            label="Resultado do mês"
            value={formatBrl(kpis.monthNet)}
            valueClass={kpis.monthNet < 0 ? "text-red-700" : "text-slate-900"}
            foot={<span className={kpis.monthNet > 0 ? "font-medium text-emerald-700" : kpis.monthNet < 0 ? "font-medium text-red-700" : ""}>{kpis.monthNet > 0 ? "Superávit" : kpis.monthNet < 0 ? "Déficit" : "Neutro"}</span>}
            accent="bg-blue-700"
          />
          <Kpi label="Saldo anterior" value={formatBrl(kpis.carried)} valueClass={kpis.carried < 0 ? "text-red-700" : "text-slate-900"} foot={<span>{settings.enabled ? (selectedYm === "ALL" ? "Visão consolidada" : "Transportado dos meses anteriores") : "Acúmulo desativado"}</span>} accent="bg-slate-400" />
          <div className="col-span-2 flex min-w-0 flex-col justify-between rounded-lg bg-slate-900 p-4 text-white shadow-sm xl:col-span-1">
            <p className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">Saldo positivo acumulado</p>
            <p className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${kpis.accumulated < 0 ? "text-red-300" : "text-white"}`}>{formatBrl(kpis.accumulated)}</p>
            <p className="mt-3 border-t border-white/10 pt-2.5 text-xs text-slate-300 tabular-nums">
              <span className={kpis.delta >= 0 ? "font-medium text-emerald-300" : "font-medium text-red-300"}>{kpis.delta >= 0 ? "+" : ""}{formatBrl(kpis.delta)}</span> no período
            </p>
          </div>
        </section>

        <section className={`${cardClass} px-4 py-3`} aria-label="Regra de acúmulo">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <button type="button" role="switch" aria-checked={settings.enabled} aria-label="Ativar acúmulo automático entre meses" onClick={() => void saveSettings({ ...settings, enabled: !settings.enabled })} className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${settings.enabled ? "bg-blue-700" : "bg-slate-300"}`}>
                <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${settings.enabled ? "left-4.5" : "left-0.5"}`} />
              </button>
              <div>
                <p className="text-sm font-medium text-slate-900">Acúmulo automático entre meses</p>
                <p className="text-xs text-slate-500">{settings.enabled ? "O saldo de cada mês é transportado para o seguinte." : "Cada mês é avaliado de forma isolada."}</p>
              </div>
            </div>
            <div className={`grid min-w-0 gap-2 sm:grid-cols-2 lg:w-[34rem] ${settings.enabled ? "" : "pointer-events-none opacity-50"}`}>
              <label className={labelClass}>
                <span className="sr-only">Regra de acúmulo</span>
                <select aria-label="Regra de acúmulo" value={settings.mode} onChange={(event) => void saveSettings({ ...settings, mode: event.target.value as AccumulateSettings["mode"] })} className={fieldClass}>
                  <option value="positive_only">Somar apenas meses positivos</option>
                  <option value="continuous_net">Saldo líquido contínuo</option>
                </select>
              </label>
              <label className={labelClass}>
                <span className="sr-only">Status considerado</span>
                <select aria-label="Status considerado" value={settings.scope} onChange={(event) => void saveSettings({ ...settings, scope: event.target.value as AccumulateSettings["scope"] })} className={fieldClass}>
                  <option value="all">Pagos e pendentes</option>
                  <option value="paid_only">Somente pagos e recebidos</option>
                </select>
              </label>
            </div>
          </div>
        </section>

        <section className="grid min-w-0 items-start gap-5 lg:grid-cols-12">
          <form id="novo-lancamento" onSubmit={submitEntry} className={`${cardClass} scroll-mt-4 lg:col-span-5 xl:col-span-4`}>
            <CardHeader
              title={editing ? "Editar lançamento" : "Novo lançamento"}
              subtitle={editing ? "Altere os campos e salve." : "Registre uma receita ou despesa."}
              action={editing ? <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => { setEditing(null); setDraft(emptyDraft(selectedYm === "ALL" ? today : `${selectedYm}-11`)); }}>Cancelar</button> : null}
            />
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-2 rounded-md border border-slate-300 bg-slate-50 p-0.5" role="radiogroup" aria-label="Tipo de lançamento">
                <KindButton active={draft.kind === "income"} dot="bg-emerald-600" onClick={() => setDraft({ ...draft, kind: "income", category: categoriesFor("income")[0] })}>Receita</KindButton>
                <KindButton active={draft.kind === "expense"} dot="bg-red-600" onClick={() => setDraft({ ...draft, kind: "expense", category: categoriesFor("expense")[0] })}>Despesa</KindButton>
              </div>
              <label className={labelClass}>Descrição<input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} maxLength={80} required placeholder="Ex.: salário, aluguel, plantão" className={`${fieldClass} mt-1.5`} /></label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Valor (R$)<input value={draft.amount} inputMode="decimal" onChange={(event) => setDraft({ ...draft, amount: maskBrlInput(event.target.value) })} placeholder="0,00" required className={`${fieldClass} mt-1.5 text-right font-medium tabular-nums`} /></label>
                <label className={labelClass}>Data<input type="date" required value={draft.occurredOn} onChange={(event) => setDraft({ ...draft, occurredOn: event.target.value })} className={`${fieldClass} mt-1.5`} /></label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Categoria<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} className={`${fieldClass} mt-1.5`}>{categoriesFor(draft.kind).map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className={labelClass}>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as TxStatus })} className={`${fieldClass} mt-1.5`}><option value="pago">Pago / Recebido</option><option value="pendente">Pendente</option></select></label>
              </div>
              {editing ? null : (
                <label className={labelClass}>Recorrência
                  <select value={draft.repeat} onChange={(event) => setDraft({ ...draft, repeat: event.target.value })} className={`${fieldClass} mt-1.5`}>
                    <option value="1">Lançamento único</option>
                    {[2, 3, 4, 5, 6, 9, 12].map((count) => <option key={count} value={count}>Repetir por {count} meses{count === 12 ? " (1 ano)" : ""}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
              <Button type="submit" disabled={pending} className="h-9 w-full bg-blue-700 text-white hover:bg-blue-800"><Plus className="size-4" />{editing ? "Salvar alterações" : "Adicionar lançamento"}</Button>
            </div>
          </form>
          <div className="min-w-0 lg:col-span-7 xl:col-span-8">
            <InsightPanel
              tab={tab}
              onTab={setTab}
              ledger={ledger}
              selectedYm={selectedYm}
              entries={entries}
              budgets={budgetMap}
              ruleLabel={!settings.enabled ? "Acúmulo desativado" : settings.mode === "positive_only" ? "Somente meses positivos" : "Saldo líquido contínuo"}
              onPickMonth={(ym) => { setYear(ym.slice(0, 4)); setMonth(ym.slice(5, 7)); }}
              onBudget={saveBudget}
            />
          </div>
        </section>

        <section className={`${cardClass} overflow-hidden`} aria-label="Planilha de lançamentos">
          <CardHeader
            title="Lançamentos"
            subtitle={`${periodLabel(selectedYm)} · ${filtered.length} ${filtered.length === 1 ? "registro" : "registros"}`}
            action={<span className="hidden text-xs text-slate-500 md:inline">Clique no status para alternar entre pago e pendente.</span>}
          />
          <div className="grid gap-2 border-b border-slate-200 px-4 py-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por descrição" aria-label="Buscar por descrição" className={`${fieldClass} pl-9`} />
            </div>
            <select aria-label="Filtrar por tipo" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className={`${fieldClass} md:col-span-2`}><option value="ALL">Todos os tipos</option><option value="income">Receitas</option><option value="expense">Despesas</option></select>
            <select aria-label="Filtrar por categoria" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={`${fieldClass} md:col-span-3`}><option value="ALL">Todas as categorias</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
            <div className="flex gap-2 md:col-span-3">
              <select aria-label="Filtrar por status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={fieldClass}><option value="ALL">Todos os status</option><option value="pago">Pagos e recebidos</option><option value="pendente">Pendentes</option></select>
              <Button type="button" variant="outline" disabled={!hasFilters} aria-label="Limpar filtros" className="h-9 w-9 shrink-0 border-slate-300 p-0" onClick={() => { setSearch(""); setTypeFilter("ALL"); setCategoryFilter("ALL"); setStatusFilter("ALL"); }}><X className="size-4" /></Button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <p className="text-sm font-medium text-slate-700">Nenhum lançamento encontrado</p>
              <p className="mt-1 text-xs text-slate-500">{hasFilters ? "Ajuste ou limpe os filtros." : "Use o formulário para registrar o primeiro lançamento deste período."}</p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5"><SortButton active={sort.field === "date"} onClick={() => toggleSort(sort, setSort, "date")}>Data</SortButton></th>
                      <th className="px-4 py-2.5">Descrição</th>
                      <th className="px-4 py-2.5">Categoria</th>
                      <th className="px-4 py-2.5">Tipo</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right"><SortButton active={sort.field === "amount"} onClick={() => toggleSort(sort, setSort, "amount")} alignRight>Valor</SortButton></th>
                      <th className="w-24 px-4 py-2.5 text-right"><span className="sr-only">Ações</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((entry) => {
                      const income = entry.kind === "income";
                      return (
                        <tr key={entry.id} className="group hover:bg-slate-50">
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-500 tabular-nums">{formatDate(entry.occurredOn)}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{entry.description}</td>
                          <td className="px-4 py-2.5"><CategoryLabel category={entry.category} /></td>
                          <td className="px-4 py-2.5 text-slate-600">{income ? "Receita" : "Despesa"}</td>
                          <td className="px-4 py-2.5"><StatusButton entry={entry} onToggle={toggleStatus} /></td>
                          <td className={`px-4 py-2.5 text-right font-medium whitespace-nowrap tabular-nums ${income ? "text-emerald-700" : "text-red-700"}`}>{income ? "" : "−"}{formatBrl(entry.amountCents)}</td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <RowActions entry={entry} onEdit={startEdit} onDelete={removeEntry} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-slate-100 md:hidden">
                {filtered.map((entry) => {
                  const income = entry.kind === "income";
                  return (
                    <li key={entry.id} className="flex flex-col gap-2 px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{entry.description}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500"><span className="tabular-nums">{formatDate(entry.occurredOn)}</span><span aria-hidden>·</span><CategoryLabel category={entry.category} /></p>
                        </div>
                        <p className={`shrink-0 text-sm font-semibold tabular-nums ${income ? "text-emerald-700" : "text-red-700"}`}>{income ? "" : "−"}{formatBrl(entry.amountCents)}</p>
                      </div>
                      <div className="flex items-center justify-between">
                        <StatusButton entry={entry} onToggle={toggleStatus} />
                        <RowActions entry={entry} onEdit={startEdit} onDelete={removeEntry} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <div className="grid gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm tabular-nums sm:grid-cols-3">
            <p className="flex justify-between gap-2 sm:block"><span className="text-slate-500">Entradas </span><strong className="font-semibold text-emerald-700">{formatBrl(footIncome)}</strong></p>
            <p className="flex justify-between gap-2 sm:block sm:text-center"><span className="text-slate-500">Saídas </span><strong className="font-semibold text-red-700">{formatBrl(footExpense)}</strong></p>
            <p className="flex justify-between gap-2 sm:block sm:text-right"><span className="text-slate-500">Saldo </span><strong className={`font-semibold ${footNet < 0 ? "text-red-700" : "text-slate-900"}`}>{formatBrl(footNet)}</strong></p>
          </div>
        </section>

        <footer className="pb-4 text-center text-xs text-slate-400">Gestor Financeiro Pessoal · valores em reais (BRL)</footer>
      </main>

      <Dialog open={confirm != null} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "clear" ? "Zerar a planilha?" : "Restaurar os exemplos?"}</DialogTitle>
            <DialogDescription>
              {confirm === "clear"
                ? "Todos os lançamentos e metas serão apagados para você começar do zero. Esta ação não pode ser desfeita."
                : "Os lançamentos atuais serão substituídos pela demonstração de outubro a dezembro de 2026."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>Cancelar</Button>
            {confirm === "reset" ? (
              <Button type="button" className="bg-blue-700 text-white hover:bg-blue-800" disabled={pending} onClick={() => void restore()}>Restaurar exemplos</Button>
            ) : (
              <Button type="button" className="bg-red-700! text-white! hover:bg-red-800!" disabled={pending} onClick={() => void clearAll()}>Zerar planilha</Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TopBar({ viewer, simulated }: { viewer?: string; simulated?: boolean }) {
  return (
    <header className="bg-slate-900 text-white">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-blue-700 text-sm font-bold">GF</span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">Gestor Financeiro Pessoal</p>
            <p className="hidden text-xs text-slate-400 sm:block">Controle de receitas, despesas e reserva</p>
          </div>
        </div>
        <InstallButton />
        {viewer ? (
          <div className="flex min-w-0 items-center gap-2 text-xs text-slate-300">
            {simulated ? <span className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-300 uppercase">Prévia</span> : null}
            <span className="hidden truncate sm:inline">{viewer}</span>
            <span className="flex size-7 items-center justify-center rounded-full bg-white/10 text-[11px] font-semibold text-white">{initials(viewer)}</span>
          </div>
        ) : null}
      </div>
    </header>
  );
}

function InstallButton() {
  const [ready, setReady] = useState<Event | null>(null);
  const [help, setHelp] = useState<"ios" | "android" | null>(null);
  const standalone = useSyncExternalStore(subscribeStandalone, standaloneNow, () => false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setReady(event);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (standalone) return null;

  return (
    <>
      <button
        type="button"
        className="rounded-md border border-white/20 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/10"
        onClick={() => {
          if (ready && "prompt" in ready) {
            void (ready as Event & { prompt: () => Promise<void> }).prompt();
            return;
          }
          const apple = /iphone|ipad|ipod/i.test(navigator.userAgent);
          setHelp(apple ? "ios" : "android");
        }}
      >
        Instalar
      </button>
      <Dialog open={help != null} onOpenChange={(open) => { if (!open) setHelp(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Instalar no celular</DialogTitle>
            <DialogDescription>
              {help === "ios"
                ? "No iPhone o Chrome e o Safari não mostram “Instalar app”. Use o botão de compartilhar."
                : "Abra este site no Chrome do celular, fora da página da Vercel. O menu do navegador é que instala o app."}
            </DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
            {help === "ios" ? (
              <>
                <li>Toque no botão Compartilhar (quadrado com a seta).</li>
                <li>Role e toque em Adicionar à Tela de Início.</li>
                <li>Confirme. O ícone Gestor fica na tela inicial.</li>
              </>
            ) : (
              <>
                <li>Toque nos três pontos do Chrome.</li>
                <li>Toque em Instalar app ou Adicionar à tela inicial.</li>
                <li>Confirme. O ícone Gestor fica na tela inicial.</li>
              </>
            )}
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
}

function standaloneNow(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches;
}

function subscribeStandalone(onChange: () => void): () => void {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {subtitle ? <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

function Kpi({ label, value, valueClass = "text-slate-900", foot, accent }: { label: string; value: string; valueClass?: string; foot: ReactNode; accent: string }) {
  return (
    <div className={`${cardClass} relative flex flex-col justify-between overflow-hidden p-3.5 sm:p-4`}>
      <span className={`absolute inset-x-0 top-0 h-0.5 ${accent}`} aria-hidden />
      <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{label}</p>
      <p className={`mt-2 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl ${valueClass}`}>{value}</p>
      <div className="mt-3 flex flex-col gap-0.5 border-t border-slate-100 pt-2.5 text-xs text-slate-500 tabular-nums sm:flex-row sm:items-center sm:justify-between sm:gap-2">{foot}</div>
    </div>
  );
}

function KindButton({ active, dot, onClick, children }: { active: boolean; dot: string; onClick: () => void; children: string }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick} className={`flex h-8 items-center justify-center gap-2 rounded text-sm font-medium transition-colors ${active ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-800"}`}>
      <span className={`size-2 rounded-full ${active ? dot : "bg-slate-300"}`} />
      {children}
    </button>
  );
}

function CategoryLabel({ category }: { category: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-slate-600">
      <span className="size-2 rounded-sm" style={{ backgroundColor: categoryColor(category) }} />
      {category}
    </span>
  );
}

function StatusButton({ entry, onToggle }: { entry: FinanceEntry; onToggle: (entry: FinanceEntry) => void }) {
  const paid = entry.status === "pago";
  const label = paid ? (entry.kind === "income" ? "Recebido" : "Pago") : "Pendente";
  return (
    <button
      type="button"
      onClick={() => onToggle(entry)}
      title={paid ? "Marcar como pendente" : "Marcar como pago"}
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium transition-colors ${paid ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"}`}
    >
      <span className={`size-1.5 rounded-full ${paid ? "bg-emerald-600" : "bg-amber-500"}`} />
      {label}
    </button>
  );
}

function RowActions({ entry, onEdit, onDelete }: { entry: FinanceEntry; onEdit: (entry: FinanceEntry) => void; onDelete: (id: string) => void }) {
  return (
    <span className="inline-flex gap-1">
      <button type="button" aria-label={`Editar ${entry.description}`} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800" onClick={() => onEdit(entry)}><Pencil className="size-4" /></button>
      <button type="button" aria-label={`Excluir ${entry.description}`} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700" onClick={() => onDelete(entry.id)}><Trash2 className="size-4" /></button>
    </span>
  );
}

function SortButton({ active, onClick, children, alignRight }: { active: boolean; onClick: () => void; children: string; alignRight?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`inline-flex items-center gap-1 uppercase hover:text-slate-800 ${alignRight ? "flex-row-reverse" : ""} ${active ? "text-slate-800" : ""}`}>
      {children}
      <ArrowDownUp className={`size-3 ${active ? "text-blue-700" : "text-slate-400"}`} />
    </button>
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
  return `${MONTHS[Number(month) - 1]} de ${year}`;
}

function formatDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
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
