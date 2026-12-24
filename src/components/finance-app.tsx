"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  CalendarDays,
  ChartNoAxesCombined,
  ChartPie,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  Landmark,
  House,
  ReceiptText,
  Moon,
  Sun,
  Monitor,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { CashChart } from "./cash-chart";
import { BankImport, type BankTab } from "./bank-import";
import { HouseholdGate } from "./household-gate";
import { Logo, monthNames } from "./dashboard";
import { Overview, type InterBalance } from "./overview";
import { interMessage, returnedFromPassport } from "./inter-time";
import { Spending, WealthChart } from "./overview-charts";
import { reserveDelta } from "@/lib/reserve";
import { useAppearance } from "./use-appearance";
import { PocketForm, EntryDetail, EntryForm, Modal, ReserveForm, type Mutation } from "./finance-forms";
import { BudgetPanel, MonthlyReport } from "./insight-panel";
import { emptyFilters, filterEntries, StatementList } from "./statement-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { buildMonthlyLedger, type FinanceEntry } from "@/lib/finance";
import type { BookView } from "@/lib/ledger";
import { currentMonthKey, shiftMonth } from "@/lib/months";
import { inPeriod, summarize } from "@/lib/reserve";
import { formatBrl } from "@/lib/money";
import { exportBackup, exportCsv } from "@/lib/export-book";

const titles = { home: "Visão geral", entries: "Extrato", evolution: "Evolução", budget: "Orçamento" };
type Page = keyof typeof titles;
type DialogState =
  | "new"
  | "edit"
  | "entry"
  | "pocket"
  | "reserve"
  | "clear"
  | "reset"
  | "import"
  | "period"
  | "samples"
  | null;
type Home = { code: string; householdName: string; members?: string[] };
const icons = { home: House, entries: ReceiptText, evolution: ChartNoAxesCombined, budget: ChartPie };
const BOOK_CACHE = "gf-book";
let cachedSnapshot: BookView | null | undefined;

function readCachedBook(): BookView | null {
  if (cachedSnapshot !== undefined) return cachedSnapshot;
  try {
    const raw = localStorage.getItem(BOOK_CACHE);
    if (!raw) {
      cachedSnapshot = null;
      return null;
    }
    const data = JSON.parse(raw) as BookView;
    cachedSnapshot =
      data && Array.isArray(data.entries) && Array.isArray(data.reserveMoves) && data.settings ? data : null;
    return cachedSnapshot;
  } catch {
    cachedSnapshot = null;
    return null;
  }
}

function writeCachedBook(book: BookView) {
  cachedSnapshot = book;
  try {
    localStorage.setItem(BOOK_CACHE, JSON.stringify(book));
  } catch {
    /* quota or private mode */
  }
}

function clearCachedBook() {
  cachedSnapshot = null;
  try {
    localStorage.removeItem(BOOK_CACHE);
  } catch {
    /* ignore */
  }
}

function subscribeBookCache() {
  return () => {};
}

function serverBookCache() {
  return null;
}

function Picker({
  period,
  choose,
  close,
}: {
  period: string;
  choose: (ym: string) => void;
  close: () => void;
}) {
  const [year, setYear] = useState(Number((period === "ALL" ? currentMonthKey() : period).slice(0, 4)));
  return (
    <Modal title="Escolher período" close={close}>
      <div className="gf-fields">
        <label>
          Ano
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {Array.from({ length: 101 }, (_, i) => (
              <option key={i}>{2000 + i}</option>
            ))}
          </select>
        </label>
        <div className="month-grid">
          {monthNames.map((name, i) => {
            const value = year + "-" + String(i + 1).padStart(2, "0");
            return (
              <button key={value} aria-pressed={value === period} onClick={() => choose(value)}>
                {name}
              </button>
            );
          })}
        </div>
        <button className="gf-submit" onClick={() => choose(currentMonthKey())}>
          Mês atual
        </button>
        <button className="gf-outline" onClick={() => choose("ALL")}>
          Todos os períodos
        </button>
      </div>
    </Modal>
  );
}

export function FinanceApp() {
  const [book, setBook] = useState<BookView | null>(null);
  const cachedBook = useSyncExternalStore(subscribeBookCache, readCachedBook, serverBookCache);
  const [home, setHome] = useState<Home | null>(null);
  const [bankBalance, setBankBalance] = useState<InterBalance | null>(null);
  const { scheme, toggle, automatic } = useAppearance();
  const [bankTab, setBankTab] = useState<BankTab>("file");
  const showBank = (tab: "file" | "inter") => {
    setBankTab(tab);
    setBank(true);
  };
  const [login, setLogin] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [page, setPage] = useState<Page>("home");
  const [period, setPeriod] = useState(() => currentMonthKey());
  const [hidden, setHidden] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [chosen, setChosen] = useState<FinanceEntry | null>(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [bank, setBank] = useState(false);
  const [backup, setBackup] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const reload = useCallback(() => setVersion((i) => i + 1), [setVersion]);
  const bankRequest = useRef<AbortController | null>(null);
  const lastAuto = useRef(0);
  const [refreshingInter, setRefreshingInter] = useState(false);
  const refreshInter = useCallback(
    async (action: "auto" | "refresh" | "passport" = "refresh") => {
      const auto = action === "auto";
      if (bankRequest.current || lock.current) return;
      if (auto) {
        if (document.visibilityState !== "visible" || Date.now() - lastAuto.current < 60_000) return;
        lastAuto.current = Date.now();
      }
      const controller = new AbortController();
      bankRequest.current = controller;
      setRefreshingInter(true);
      try {
        const res = await fetch("/api/pluggy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
          signal: controller.signal,
        });
        const next = await res.json();
        if (!res.ok) throw Error(next.error || "Não foi possível consultar o Inter.");
        if (!auto && !controller.signal.aborted) {
          toast(next.inactive ? "Consulte a conexão do Inter." : interMessage(next));
        }
        if (!controller.signal.aborted && !next.skipped) reload();
      } catch (err) {
        if (!controller.signal.aborted) {
          if (!auto) toast.error(err instanceof Error ? err.message : "Falha ao atualizar o saldo.");
          reload();
        }
      } finally {
        if (bankRequest.current === controller) {
          bankRequest.current = null;
          setRefreshingInter(false);
        }
      }
    },
    [reload],
  );
  const close = useCallback(() => {
    setDialog(null);
    setChosen(null);
    setBackup(null);
  }, [setDialog, setChosen, setBackup]);
  const signOut = useCallback(() => {
    bankRequest.current?.abort();
    lastAuto.current = 0;
    clearCachedBook();
    setLogin(true);
    setBook(null);
    setHome(null);
    setBankBalance(null);
    close();
    setFilters(emptyFilters);
    setPage("home");
    setPeriod(currentMonthKey());
    setBank(false);
  }, [close, setLogin, setBook, setHome, setBankBalance, setFilters, setPage, setPeriod, setBank]);
  useEffect(() => {
    if (login) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function open() {
      try {
        const [res, session, bank] = await Promise.all([
          fetch("/api/book", { signal, cache: "no-store" }),
          fetch("/api/auth", { signal, cache: "no-store" }).catch(() => null),
          fetch("/api/pluggy?view=balance", { signal, cache: "no-store" }).catch(() => null),
        ]);
        if (signal.aborted) return;
        if (res.status === 401) {
          signOut();
          return;
        }
        if (!res.ok) throw new Error();
        const data: BookView = await res.json();
        if (signal.aborted) return;
        setBook(data);
        writeCachedBook(data);
        setError("");
        const who = session?.ok ? await session.json().catch(() => null) : null;
        const feed = bank?.ok ? await bank.json().catch(() => null) : null;
        if (!signal.aborted) {
          setHome(who?.code ? who : null);
          setBankBalance(
            who?.code &&
              feed?.ready &&
              Number.isSafeInteger(feed.balance) &&
              typeof feed.last === "string" &&
              Number.isFinite(Date.parse(feed.last))
              ? {
                  balance: feed.balance,
                  last: feed.last,
                  active: !!feed.active,
                  warning: !!feed.warning,
                  bankAt: feed.bankAt,
                  passportAt: feed.passportAt,
                  liveResult: feed.liveResult,
                }
              : null,
          );
          if (who?.code && feed?.ready && feed.active && !lock.current && !bankRequest.current) {
            if (returnedFromPassport()) void refreshInter("passport");
            else if (feed.checkDue) void refreshInter("auto");
          }
        }
      } catch {
        if (!signal.aborted) {
          setBankBalance(null);
          setError("Não foi possível atualizar a planilha.");
        }
      }
    }
    void open();
    return () => controller.abort();
  }, [version, login, signOut, refreshInter]);
  useEffect(() => {
    function sync() {
      if (!login && !dialog && !bank && !lock.current) reload();
    }
    const refreshVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    const timer = window.setInterval(refreshVisible, 5 * 60 * 1000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.clearInterval(timer);
    };
  }, [login, dialog, bank, reload]);
  const mutate: Mutation = async (path, method, body, message, newPeriod) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const res = await fetch(path, {
        method,
        headers: { "content-type": "application/json" },
        body: body == null ? undefined : body instanceof File ? body : JSON.stringify(body),
      });
      if (res.status === 401) {
        signOut();
        return false;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 409) reload();
        throw new Error(data?.error ?? "Não foi possível salvar.");
      }
      close();
      if (path === "/api/auth") {
        signOut();
        return true;
      }
      if (newPeriod) setPeriod(newPeriod);
      if (path === "/api/examples" || path === "/api/book" || path === "/api/import") navigate("home");
      toast.success(message);
      reload();
      return true;
    } catch (e) {
      toast.error(
        e instanceof TypeError
          ? "Sem conexão. Confira os dados antes de tentar novamente."
          : e instanceof Error
            ? e.message
            : "Não foi possível salvar.",
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  function navigate(next: Page, due = false) {
    setPage(next);
    setFilters(due ? { ...emptyFilters, kind: "expense", status: "pendente" } : emptyFilters);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function showEntry(entry: FinanceEntry) {
    setChosen(entry);
    setDialog("entry");
  }
  function choose(ym: string) {
    setPeriod(ym);
    close();
  }
  const shown = login ? null : (book ?? cachedBook);
  const entries = useMemo(
    () => shown?.entries.filter((e) => inPeriod(e.occurredOn, period)) ?? [],
    [shown, period],
  );
  const moves = useMemo(
    () => shown?.reserveMoves.filter((e) => inPeriod(e.occurredOn, period)) ?? [],
    [shown, period],
  );
  const ledger = useMemo(
    () => (shown ? buildMonthlyLedger(shown.entries, shown.settings, period) : []),
    [shown, period],
  );
  const filtered = useMemo(() => filterEntries(entries, filters), [entries, filters]);
  if (login)
    return (
      <HouseholdGate
        onReady={() => {
          setLogin(false);
          setError("");
          reload();
        }}
      />
    );
  if (!shown)
    return (
      <div className="gf-app">
        <div className="upper">
          <div className="mast">
            <Logo />
          </div>
        </div>
        <main className="deskbody">
          <div className="opening-brand">
            <Logo />
            <p role="status">{error || "Carregando o painel…"}</p>
          </div>
          {error && (
            <button className="primary" onClick={reload}>
              Tentar de novo
            </button>
          )}
        </main>
      </div>
    );
  const g = summarize(shown.entries, shown.reserveMoves, period);
  const budgets = Object.fromEntries(shown.budgets.map((b) => [b.category, b.limitCents]));
  const all = period === "ALL";
  const months = all ? Math.max(1, ledger.length) : 1;
  const previous =
    !all && period > "2000-01" ? summarize(shown.entries, shown.reserveMoves, shiftMonth(period, -1)) : null;
  const others = home?.members?.filter((n) => n !== shown.viewerName) ?? [];
  const month = monthNames[Number(period.slice(5)) - 1] ?? "";
  const shared = { period, book: shown, busy, close, mutate, hidden };
  const navLink = (key: Page, mobile = false) => {
    const Icon = icons[key];
    return (
      <button key={key} aria-current={page === key ? "page" : undefined} onClick={() => navigate(key)}>
        {mobile && <Icon className="gi" />}
        {key === "home" ? "Início" : key === "entries" && mobile ? "Extrato" : titles[key]}
      </button>
    );
  };
  const reportRows = page === "entries" ? filtered : entries;
  const initials =
    shown.viewerName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "GF";
  const confirm =
    dialog === "clear" || dialog === "reset" || dialog === "import" || dialog === "samples"
      ? {
          clear: {
            title: "Zerar a planilha?",
            message: "Isso apaga os lançamentos, os limites e a reserva de toda a conta.",
            action: "Zerar planilha",
            url: "/api/book",
            method: "DELETE",
            result: "Planilha zerada.",
          },
          reset: {
            title: "Restaurar exemplos?",
            message:
              "A demonstração de outubro a dezembro de 2026 substituirá os lançamentos, a reserva, os limites e as regras da conta.",
            action: "Restaurar exemplos",
            url: "/api/examples",
            method: "POST",
            result: "Exemplos restaurados.",
          },
          import: {
            title: "Importar backup?",
            message:
              "O arquivo " +
              backup?.name +
              " substituirá todos os lançamentos, limites, regras e movimentações da reserva. Backups da versão anterior não contêm reserva e deixam esse saldo em zero.",
            action: "Importar e substituir",
            url: "/api/import",
            method: "POST",
            result: "Backup restaurado.",
          },
          samples: {
            title: "Remover os exemplos?",
            message: "Só os lançamentos e limites marcados como demonstração serão removidos.",
            action: "Remover exemplos",
            url: "/api/samples",
            method: "DELETE",
            result: "Exemplos removidos.",
          },
        }[dialog]
      : null;
  return (
    <div className="gf-app">
      <header className="upper">
        <div className="mast">
          <Logo />
          <nav className="navdesk" aria-label="Principal">
            {(Object.keys(titles) as Page[]).map((p) => navLink(p))}
          </nav>
          <div className="profile">
            <button className="eye theme-toggle" aria-label="Alternar tema claro ou escuro" onClick={toggle}>
              <Sun className="gi sun-icon" />
              <Moon className="gi moon-icon" />
            </button>
            {page !== "home" && (
              <button
                className="eye"
                aria-pressed={hidden}
                aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
                onClick={() => setHidden(!hidden)}
              >
                {hidden ? <EyeOff className="gi" /> : <Eye className="gi" />}
              </button>
            )}
            <span className="vline" />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<button aria-label="Conta, dados e exportação" className="account" />}
              >
                <span className="faces">
                  <span className="avatar">{initials}</span>
                  {!!others.length && (
                    <span className="avatar avatar-other">
                      {others.length > 1 ? "+" + others.length : others[0].slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </span>
                <span className="family">
                  {home ? "Minha família" : shown.simulated ? "Conta local" : shown.viewerName}
                  {home && (
                    <small>{[shown.viewerName, ...others].map((n) => n.split(" ")[0]).join(" e ")}</small>
                  )}
                </span>
                <ChevronDown className="gi gsmall" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="gf-menu w-64">
                <div className="px-2 py-2 text-sm font-semibold wrap-anywhere">
                  {shown.viewerName}
                  {home && (
                    <p className="mt-1 text-xs font-normal text-slate-600">
                      {home.householdName} · {home.code}
                    </p>
                  )}
                </div>
                {home && (
                  <DropdownMenuItem
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(home.code);
                        toast.success("Código copiado.");
                      } catch {
                        toast.error("Copie o código exibido na conta.");
                      }
                    }}
                  >
                    <Copy />
                    Copiar código da família
                  </DropdownMenuItem>
                )}
                {home?.members &&
                  home.members.length > 1 &&
                  home.members.map((name) => (
                    <DropdownMenuItem
                      key={name}
                      onClick={() => {
                        navigate("entries");
                        setFilters({ ...emptyFilters, person: ":" + name });
                      }}
                    >
                      <ReceiptText />
                      Extrato de {name}
                    </DropdownMenuItem>
                  ))}
                <DropdownMenuItem onClick={toggle}>
                  <Moon />
                  Alternar tema
                </DropdownMenuItem>
                {scheme !== "system" && (
                  <DropdownMenuItem onClick={automatic}>
                    <Monitor />
                    Usar tema do aparelho
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setDialog("reserve")}>
                  <Plus />
                  Movimentar reserva
                </DropdownMenuItem>
                <DropdownMenuItem onClick={reload}>
                  <RefreshCw />
                  Atualizar dados
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => showBank("file")}>
                  <Landmark />
                  Importar extrato do banco
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    if (!reportRows.length) return toast.error("Nenhum lançamento para exportar.");
                    exportCsv(reportRows, period);
                  }}
                >
                  <FileSpreadsheet />
                  Exportar {page === "entries" ? "seleção" : "período"} (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportBackup(shown)}>
                  <FileJson />
                  Backup completo (JSON)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => input.current?.click()}>
                  <Upload />
                  Importar backup JSON
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/downloads/GestorFinanceiro.apk" download="GestorFinanceiro.apk" />}
                >
                  <Download />
                  Baixar aplicativo Android
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setDialog("reset")}>
                  <RotateCcw />
                  Restaurar exemplos
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setDialog("clear")}>
                  <Trash2 />
                  Zerar planilha
                </DropdownMenuItem>
                {home && (
                  <DropdownMenuItem onClick={() => void mutate("/api/auth", "DELETE", null, "")}>
                    <LogOut />
                    Sair da conta
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <input
        hidden
        type="file"
        accept=".json,application/json"
        ref={input}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) {
            setBackup(file);
            setDialog("import");
          }
        }}
      />
      <main className="deskbody">
        <div className="titlebar">
          <h1>{titles[page]}</h1>
          <div className="monthbox">
            <button
              disabled={period === "2000-01"}
              aria-label="Mês anterior"
              onClick={() => choose(all ? currentMonthKey() : shiftMonth(period, -1))}
            >
              <ChevronLeft className="gi gsmall" />
            </button>
            <button
              className="monthtrigger"
              aria-label="Escolher mês e ano"
              onClick={() => setDialog("period")}
            >
              <strong>
                <CalendarDays className="gi gsmall" />
                <span className="fulldate">
                  {all ? "Todos os períodos" : month + " " + period.slice(0, 4)}
                </span>
                <span className="shortdate">
                  {all ? "Todos" : month.slice(0, 3) + " " + period.slice(0, 4)}
                </span>
              </strong>
            </button>
            <button
              disabled={period === "2100-12"}
              aria-label="Próximo mês"
              onClick={() => choose(all ? currentMonthKey() : shiftMonth(period, 1))}
            >
              <ChevronRight className="gi gsmall" />
            </button>
          </div>
          <button className="primary" onClick={() => setDialog("new")}>
            <Plus className="gi" />
            Novo lançamento
          </button>
        </div>
        {error && (
          <div className="gf-banner" role="alert">
            {error}
            <button className="textact" onClick={reload}>
              Atualizar
            </button>
          </div>
        )}
        {shown.hasSamples && (
          <div className="gf-banner">
            Dados de demonstração · Out a Dez de 2026
            <button className="textact" onClick={() => setDialog("samples")}>
              Remover exemplos
            </button>
          </div>
        )}
        {page === "home" && (
          <Overview
            period={period}
            entries={entries}
            moves={moves}
            summary={g}
            hidden={hidden}
            bank={bankBalance}
            refreshingInter={refreshingInter}
            refreshInter={() => void refreshInter()}
            key={period}
            months={months}
            budgets={budgets}
            previous={previous}
            openInter={() => showBank("inter")}
            toggleHidden={() => setHidden(!hidden)}
            showBudget={() => navigate("budget")}
            openEntry={showEntry}
            openPocket={() => setDialog("pocket")}
            openMove={() => setDialog("reserve")}
            showList={(due) => navigate("entries", due)}
            showEvolution={() => navigate("evolution")}
          />
        )}
        {page === "entries" && (
          <StatementList
            key={period}
            members={home?.members}
            period={period}
            entries={entries}
            filtered={filtered}
            filters={filters}
            setFilters={setFilters}
            open={showEntry}
            hidden={hidden}
            busy={busy}
            toggle={(e) =>
              void mutate(
                "/api/entries/" + e.id,
                "PATCH",
                { status: e.status === "pago" ? "pendente" : "pago" },
                "Status atualizado.",
              )
            }
          />
        )}
        {page === "evolution" && (
          <>
            {!all && (
              <section className="gf-overview in-report">
                <div className="block">
                  <h2>Resumo da planilha</h2>
                  <WealthChart
                    entries={entries}
                    hidden={hidden}
                    period={period}
                    opening={g.opening + g.reserve - moves.reduce((sum, m) => sum + reserveDelta(m), 0)}
                  />
                  {!hidden && previous && (
                    <div className="compare">
                      <span>
                        Saídas líquidas · {month}
                        <b>{formatBrl(g.paid)}</b>
                      </span>
                      <span>
                        Mês anterior completo<b>{formatBrl(previous.paid)}</b>
                      </span>
                    </div>
                  )}
                </div>
              </section>
            )}
            {!all && (
              <CashChart
                opening={g.opening}
                overdue={g.overdue}
                period={period}
                entries={entries}
                moves={moves}
                hidden={hidden}
              />
            )}
            {hidden ? (
              <div className="pnl nada">Valores ocultos</div>
            ) : (
              <MonthlyReport
                ledger={ledger}
                settings={shown.settings}
                selectedYm={period}
                busy={busy}
                save={(settings) => void mutate("/api/settings", "PUT", settings, "Regra salva.")}
                onPickMonth={(ym) => {
                  choose(ym);
                  navigate("home");
                }}
              />
            )}
          </>
        )}
        {page === "budget" && (
          <>
            <div className="gf-overview budget-glance">
              <Spending
                entries={entries}
                hidden={hidden}
                months={months}
                budgets={budgets}
                showBudget={() =>
                  document.getElementById("budget-control")?.scrollIntoView({ block: "start" })
                }
              />
            </div>
            <div id="budget-control" />
            <BudgetPanel
              entries={entries}
              months={months}
              budgets={budgets}
              hidden={hidden}
              busy={busy}
              save={(category, limitCents) =>
                mutate("/api/budgets", "PUT", { category, limitCents, month: "mensal" }, "Limite atualizado.")
              }
            />
          </>
        )}
      </main>
      <nav className="bottom" aria-label="Navegação no celular">
        {navLink("home", true)}
        {navLink("entries", true)}
        <button className="add" aria-label="Novo lançamento" onClick={() => setDialog("new")}>
          <Plus className="gi" />
        </button>
        {navLink("evolution", true)}
        {navLink("budget", true)}
      </nav>
      <BankImport
        tab={bankTab}
        setTab={setBankTab}
        hidden={hidden}
        moves={shown.reserveMoves}
        entries={shown.entries}
        open={bank}
        onOpenChange={setBank}
        onImported={reload}
      />
      {dialog === "period" && <Picker period={period} choose={choose} close={close} />}
      {dialog === "pocket" && <PocketForm {...shared} />}
      {dialog === "reserve" && <ReserveForm {...shared} />}
      {dialog === "entry" && chosen && (
        <EntryDetail {...shared} entry={chosen} edit={() => setDialog("edit")} />
      )}
      {(dialog === "new" || dialog === "edit") && (
        <EntryForm {...shared} entry={dialog === "edit" ? chosen : null} />
      )}
      {confirm && (
        <Modal title={confirm.title} description={confirm.message} close={close} busy={busy}>
          <button className="gf-outline" onClick={() => exportBackup(shown)}>
            <Download size={16} />
            Baixar backup antes de continuar
          </button>
          <button
            className="gf-submit danger"
            disabled={busy}
            onClick={() =>
              void mutate(
                confirm.url,
                confirm.method,
                dialog === "import" ? backup : null,
                confirm.result,
                dialog === "reset" ? "2026-12" : undefined,
              )
            }
          >
            {busy ? "Aguarde…" : confirm.action}
          </button>
          <button className="gf-outline" disabled={busy} onClick={close}>
            Cancelar
          </button>
        </Modal>
      )}
    </div>
  );
}
