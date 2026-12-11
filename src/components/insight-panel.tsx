"use client";

import { EXPENSE_CATEGORIES, categoryColor } from "@/lib/categories";
import { maskBrlInput, type FinanceEntry, type MonthLedgerRow } from "@/lib/finance";
import { formatBrl, parseBrlToCents } from "@/lib/money";
import { formatMonthLabel } from "@/lib/months";

type Tab = "evolution" | "categories" | "budgets";

export function InsightPanel({
  tab,
  onTab,
  ledger,
  selectedYm,
  entries,
  budgets,
  ruleLabel,
  onPickMonth,
  onBudget,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  ledger: MonthLedgerRow[];
  selectedYm: string;
  entries: FinanceEntry[];
  budgets: Record<string, number>;
  ruleLabel: string;
  onPickMonth: (ym: string) => void;
  onBudget: (category: string, limitCents: number) => void;
}) {
  const periodEntries = entries.filter((entry) => selectedYm === "ALL" || entry.occurredOn.startsWith(selectedYm));
  const spent = new Map<string, number>();
  for (const entry of periodEntries) {
    if (entry.kind !== "expense") continue;
    spent.set(entry.category, (spent.get(entry.category) ?? 0) + entry.amountCents);
  }

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
        <div className="flex flex-wrap gap-1.5">
          <TabButton active={tab === "evolution"} onClick={() => onTab("evolution")}>Evolução do saldo</TabButton>
          <TabButton active={tab === "categories"} onClick={() => onTab("categories")}>Despesas por categoria</TabButton>
          <TabButton active={tab === "budgets"} onClick={() => onTab("budgets")}>Metas de orçamento</TabButton>
        </div>
        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">{periodTitle(selectedYm)}</span>
      </div>

      {tab === "evolution" ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
            <p className="text-xs text-slate-500">Barras: saldo de cada mês. Linha verde: saldo positivo acumulado.</p>
            <span className="self-start rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{ruleLabel}</span>
          </div>
          <EvolutionChart rows={ledger} />
          <div className="max-h-48 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                <tr>
                  <th className="px-3 py-2">Mês</th>
                  <th className="px-3 py-2 text-right">Entradas</th>
                  <th className="px-3 py-2 text-right">Saídas</th>
                  <th className="px-3 py-2 text-right">Saldo do mês</th>
                  <th className="px-3 py-2 text-right text-emerald-700">Acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">Nenhum lançamento para mostrar a evolução.</td></tr>
                ) : ledger.map((row) => (
                  <tr key={row.ym} onClick={() => onPickMonth(row.ym)} className={`cursor-pointer ${row.ym === selectedYm ? "bg-indigo-50 font-semibold" : "hover:bg-slate-50"}`}>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {periodTitle(row.ym)}
                      {row.ym === selectedYm ? <span className="ml-1 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] text-white">Atual</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right text-emerald-600">{formatBrl(row.incomeEffective)}</td>
                    <td className="px-3 py-2 text-right text-rose-600">{formatBrl(row.expenseEffective)}</td>
                    <td className={`px-3 py-2 text-right ${row.netEffective >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{signed(row.netEffective)}</td>
                    <td className={`bg-emerald-50/40 px-3 py-2 text-right font-bold ${row.accumulatedBalance >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{formatBrl(row.accumulatedBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "categories" ? <CategorySplit spent={spent} /> : null}
      {tab === "budgets" ? <BudgetList spent={spent} budgets={budgets} onBudget={onBudget} /> : null}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className={active ? "rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700" : "rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"}>
      {children}
    </button>
  );
}

function EvolutionChart({ rows }: { rows: MonthLedgerRow[] }) {
  if (rows.length === 0) return <p className="py-10 text-center text-xs text-slate-400">Sem meses para o gráfico.</p>;
  const width = 640;
  const height = 220;
  const pad = { left: 4, right: 4, top: 16, bottom: 28 };
  const values = rows.flatMap((row) => [row.netEffective, row.accumulatedBalance]);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values, 1);
  const span = max - min || 1;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const xAt = (index: number) => pad.left + (rows.length === 1 ? innerW / 2 : (index / (rows.length - 1)) * innerW);
  const yAt = (value: number) => pad.top + ((max - value) / span) * innerH;
  const zero = yAt(0);
  const barW = Math.min(26, (innerW / rows.length) * 0.42);
  const line = rows.map((row, index) => `${index === 0 ? "M" : "L"} ${xAt(index)} ${yAt(row.accumulatedBalance)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full sm:h-60" role="img" aria-label="Evolução do saldo acumulado">
      <line x1={pad.left} x2={width - pad.right} y1={zero} y2={zero} stroke="#e2e8f0" />
      {rows.map((row, index) => {
        const x = xAt(index) - barW / 2;
        const y = yAt(Math.max(row.netEffective, 0));
        const h = Math.abs(yAt(row.netEffective) - zero);
        return <rect key={row.ym} x={x} y={row.netEffective >= 0 ? y : zero} width={barW} height={Math.max(h, 1)} rx={4} fill={row.netEffective >= 0 ? "rgba(79,70,229,0.7)" : "rgba(244,63,94,0.7)"} />;
      })}
      <path d={line} fill="none" stroke="#10b981" strokeWidth={3} />
      {rows.map((row, index) => (
        <g key={`${row.ym}-label`}>
          <circle cx={xAt(index)} cy={yAt(row.accumulatedBalance)} r={4} fill="#10b981" stroke="#fff" strokeWidth={2} />
          <text x={xAt(index)} y={height - 8} textAnchor="middle" fontSize={11} fill="#475569">{shortYm(row.ym)}</text>
        </g>
      ))}
    </svg>
  );
}

function CategorySplit({ spent }: { spent: Map<string, number> }) {
  const slices = [...spent.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const total = slices.reduce((sum, [, value]) => sum + value, 0);
  if (total === 0) return <p className="py-16 text-center text-xs text-slate-400">Nenhuma despesa lançada neste período.</p>;
  const stops = slices.reduce<{ parts: string[]; cursor: number }>((acc, [category, value]) => {
    const next = acc.cursor + (value / total) * 100;
    return { parts: [...acc.parts, `${categoryColor(category)} ${acc.cursor}% ${next}%`], cursor: next };
  }, { parts: [], cursor: 0 }).parts;
  return (
    <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-center">
      <div className="relative size-52 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops.join(",")})` }} aria-hidden>
        <div className="absolute inset-[18%] rounded-full bg-white" />
      </div>
      <ul className="grid gap-2 text-sm">
        {slices.map(([category, value]) => (
          <li key={category} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: categoryColor(category) }} />
            <span>{category}</span>
            <span className="font-mono text-xs text-slate-500">{formatBrl(value)} · {Math.round((value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BudgetList({ spent, budgets, onBudget }: { spent: Map<string, number>; budgets: Record<string, number>; onBudget: (category: string, limitCents: number) => void }) {
  let target = 0;
  let used = 0;
  for (const category of EXPENSE_CATEGORIES) {
    const limit = budgets[category] ?? 0;
    if (limit > 0) {
      target += limit;
      used += spent.get(category) ?? 0;
    }
  }
  return (
    <div className="mt-4 space-y-3">
      <p className="text-xs text-slate-500">
        Teto mensal por categoria. Verde abaixo de 80%, amarelo até 100%, vermelho acima. Metas {formatBrl(target)} · gasto {formatBrl(used)}.
      </p>
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto pr-1">
        {EXPENSE_CATEGORIES.map((category) => {
          const spentCents = spent.get(category) ?? 0;
          const limit = budgets[category] ?? 0;
          const pct = limit > 0 ? Math.round((spentCents / limit) * 100) : 0;
          const bar = pct > 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-400" : "bg-emerald-500";
          return (
            <li key={category} className="space-y-1.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: categoryColor(category) }} />
                  {category}
                  {limit > 0 ? <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${pct > 100 ? "bg-rose-50 text-rose-700" : pct >= 80 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{pct}%</span> : <span className="text-[10px] text-slate-400">Sem teto</span>}
                </span>
                <label className="flex items-center gap-1 text-[11px] text-slate-400">
                  Teto R$
                  <input
                    defaultValue={limit > 0 ? maskBrlInput(String(limit)) : ""}
                    key={`${category}-${limit}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    aria-label={`Teto de ${category}`}
                    onBlur={(event) => {
                      const raw = event.target.value.trim();
                      const cents = raw === "" || raw === "0,00" ? 0 : parseBrlToCents(raw);
                      if (cents == null) return;
                      onBudget(category, cents);
                    }}
                    className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </label>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={`${bar} h-full rounded-full`} style={{ width: `${limit > 0 ? Math.min(100, pct) : 0}%` }} />
              </div>
              <p className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                <span>Gasto: {formatBrl(spentCents)}</span>
                {limit > 0 ? <span>Restante: {formatBrl(limit - spentCents)}</span> : null}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function periodTitle(ym: string): string {
  if (ym === "ALL") return "Todos os períodos";
  const label = formatMonthLabel(ym);
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1).replace(" de ", "/");
}

function shortYm(ym: string): string {
  const [year, month] = ym.split("-");
  const names = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  return `${names[Number(month) - 1]}/${year.slice(2)}`;
}

function signed(cents: number): string {
  return `${cents > 0 ? "+" : ""}${formatBrl(cents)}`;
}
