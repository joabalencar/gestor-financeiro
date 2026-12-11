"use client";

import { EXPENSE_CATEGORIES, categoryColor } from "@/lib/categories";
import { maskBrlInput, type FinanceEntry, type MonthLedgerRow } from "@/lib/finance";
import { formatBrl, parseBrlToCents } from "@/lib/money";

type Tab = "evolution" | "categories" | "budgets";

const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SHORT_MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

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
  const spent = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== "expense") continue;
    if (selectedYm !== "ALL" && !entry.occurredOn.startsWith(selectedYm)) continue;
    spent.set(entry.category, (spent.get(entry.category) ?? 0) + entry.amountCents);
  }

  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-end justify-between gap-2 border-b border-slate-200 px-4">
        <div className="-mb-px flex gap-5 overflow-x-auto" role="tablist">
          <TabButton active={tab === "evolution"} onClick={() => onTab("evolution")}>Evolução</TabButton>
          <TabButton active={tab === "categories"} onClick={() => onTab("categories")}>Por categoria</TabButton>
          <TabButton active={tab === "budgets"} onClick={() => onTab("budgets")}>Orçamento</TabButton>
        </div>
        <span className="mb-2.5 hidden shrink-0 text-xs text-slate-500 sm:inline">{periodTitle(selectedYm)}</span>
      </div>

      {tab === "evolution" ? (
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-400" />Resultado do mês</span>
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-blue-700" />Saldo acumulado</span>
            </div>
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600">{ruleLabel}</span>
          </div>
          <div className="sm:hidden"><EvolutionChart rows={ledger} selectedYm={selectedYm} width={340} height={220} /></div>
          <div className="hidden sm:block"><EvolutionChart rows={ledger} selectedYm={selectedYm} width={640} height={230} /></div>
          <div className="max-h-52 overflow-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2">Mês</th>
                  <th className="hidden px-3 py-2 text-right sm:table-cell">Entradas</th>
                  <th className="hidden px-3 py-2 text-right sm:table-cell">Saídas</th>
                  <th className="px-3 py-2 text-right">Resultado</th>
                  <th className="px-3 py-2 text-right">Acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">Sem lançamentos para mostrar a evolução.</td></tr>
                ) : ledger.map((row) => {
                  const current = row.ym === selectedYm;
                  return (
                    <tr key={row.ym} onClick={() => onPickMonth(row.ym)} className={`cursor-pointer ${current ? "bg-blue-50/70" : "hover:bg-slate-50"}`}>
                      <td className={`px-3 py-2 whitespace-nowrap ${current ? "font-semibold text-blue-900" : "text-slate-700"}`}>
                        {current ? <span className="mr-2 inline-block h-3.5 w-0.5 translate-y-0.5 bg-blue-700" aria-hidden /> : null}
                        <span className="sm:hidden">{shortYm(row.ym)}</span>
                        <span className="hidden sm:inline">{periodTitle(row.ym)}</span>
                      </td>
                      <td className="hidden px-3 py-2 text-right text-slate-600 sm:table-cell">{formatBrl(row.incomeEffective)}</td>
                      <td className="hidden px-3 py-2 text-right text-slate-600 sm:table-cell">{formatBrl(row.expenseEffective)}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${row.netEffective < 0 ? "text-red-700" : "text-emerald-700"}`}>{signed(row.netEffective)}</td>
                      <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${row.accumulatedBalance < 0 ? "text-red-700" : "text-slate-900"}`}>{formatBrl(row.accumulatedBalance)}</td>
                    </tr>
                  );
                })}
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
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`border-b-2 py-3 text-sm font-medium whitespace-nowrap transition-colors ${active ? "border-blue-700 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}
    >
      {children}
    </button>
  );
}

function EvolutionChart({ rows, selectedYm, width, height }: { rows: MonthLedgerRow[]; selectedYm: string; width: number; height: number }) {
  if (rows.length === 0) return <p className="py-12 text-center text-sm text-slate-500">Sem meses para o gráfico.</p>;
  const pad = { left: 56, right: 12, top: 12, bottom: 26 };
  const values = rows.flatMap((row) => [row.netEffective, row.accumulatedBalance]);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values, 1);
  const step = niceStep((rawMax - rawMin) / 4);
  const min = Math.floor(rawMin / step) * step;
  const max = Math.ceil(rawMax / step) * step;
  const span = max - min || 1;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / rows.length;
  const xAt = (index: number) => pad.left + slot * index + slot / 2;
  const yAt = (value: number) => pad.top + ((max - value) / span) * innerH;
  const zero = yAt(0);
  const barW = Math.min(28, slot * 0.45);
  const ticks: number[] = [];
  for (let value = min; value <= max + 1; value += step) ticks.push(value);
  const line = rows.map((row, index) => `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(1)} ${yAt(row.accumulatedBalance).toFixed(1)}`).join(" ");
  const labelEvery = Math.ceil(rows.length / (width < 500 ? 6 : 12));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Gráfico da evolução do saldo acumulado">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={pad.left} x2={width - pad.right} y1={yAt(tick)} y2={yAt(tick)} stroke={tick === 0 ? "#94a3b8" : "#e2e8f0"} strokeDasharray={tick === 0 ? undefined : "3 3"} />
          <text x={pad.left - 8} y={yAt(tick) + 4} textAnchor="end" fontSize={10} fill="#64748b">{compactBrl(tick)}</text>
        </g>
      ))}
      {rows.map((row, index) => {
        const top = yAt(Math.max(row.netEffective, 0));
        const h = Math.max(Math.abs(yAt(row.netEffective) - zero), 1);
        const current = row.ym === selectedYm;
        const fill = row.netEffective < 0 ? (current ? "#b91c1c" : "#fca5a5") : current ? "#475569" : "#cbd5e1";
        return <rect key={row.ym} x={xAt(index) - barW / 2} y={row.netEffective >= 0 ? top : zero} width={barW} height={h} rx={2} fill={fill} />;
      })}
      <path d={line} fill="none" stroke="#1d4ed8" strokeWidth={2.25} strokeLinejoin="round" />
      {rows.map((row, index) => (
        <g key={`${row.ym}-p`}>
          <circle cx={xAt(index)} cy={yAt(row.accumulatedBalance)} r={3.5} fill="#fff" stroke="#1d4ed8" strokeWidth={2} />
          {index % labelEvery === 0 ? <text x={xAt(index)} y={height - 8} textAnchor="middle" fontSize={10} fill={row.ym === selectedYm ? "#0f172a" : "#64748b"} fontWeight={row.ym === selectedYm ? 600 : 400}>{shortYm(row.ym)}</text> : null}
        </g>
      ))}
    </svg>
  );
}

function CategorySplit({ spent }: { spent: Map<string, number> }) {
  const slices = [...spent.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const total = slices.reduce((sum, [, value]) => sum + value, 0);
  if (total === 0) return <p className="px-4 py-16 text-center text-sm text-slate-500">Nenhuma despesa lançada neste período.</p>;
  const stops = slices.reduce<{ parts: string[]; cursor: number }>((acc, [category, value]) => {
    const next = acc.cursor + (value / total) * 100;
    return { parts: [...acc.parts, `${categoryColor(category)} ${acc.cursor}% ${next}%`], cursor: next };
  }, { parts: [], cursor: 0 }).parts;
  return (
    <div className="grid items-center gap-6 p-4 sm:grid-cols-[auto_1fr]">
      <div className="relative mx-auto size-44 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops.join(",")})` }} aria-hidden>
        <div className="absolute inset-[22%] flex flex-col items-center justify-center rounded-full bg-white">
          <span className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">Total</span>
          <span className="text-sm font-semibold text-slate-900 tabular-nums">{formatBrl(total)}</span>
        </div>
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          <tr className="border-b border-slate-200">
            <th className="py-2 text-left">Categoria</th>
            <th className="py-2 text-right">Valor</th>
            <th className="w-16 py-2 text-right">%</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {slices.map(([category, value]) => (
            <tr key={category}>
              <td className="py-2"><span className="inline-flex items-center gap-2 text-slate-700"><span className="size-2.5 rounded-sm" style={{ backgroundColor: categoryColor(category) }} />{category}</span></td>
              <td className="py-2 text-right text-slate-900">{formatBrl(value)}</td>
              <td className="py-2 text-right text-slate-500">{((value / total) * 100).toFixed(1).replace(".", ",")}%</td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const overall = target > 0 ? Math.round((used / target) * 100) : 0;
  return (
    <div className="p-4">
      <div className="mb-3 grid grid-cols-3 gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs tabular-nums">
        <div><p className="text-slate-500">Orçado</p><p className="mt-0.5 text-sm font-semibold text-slate-900">{formatBrl(target)}</p></div>
        <div><p className="text-slate-500">Realizado</p><p className="mt-0.5 text-sm font-semibold text-slate-900">{formatBrl(used)}</p></div>
        <div><p className="text-slate-500">Execução</p><p className={`mt-0.5 text-sm font-semibold ${toneText(overall)}`}>{overall}%</p></div>
      </div>
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto pr-1">
        {EXPENSE_CATEGORIES.map((category) => {
          const spentCents = spent.get(category) ?? 0;
          const limit = budgets[category] ?? 0;
          const pct = limit > 0 ? Math.round((spentCents / limit) * 100) : 0;
          return (
            <li key={category} className="space-y-1.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-800">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: categoryColor(category) }} />
                  <span className="truncate">{category}</span>
                  {limit > 0 ? <span className={`text-xs font-semibold tabular-nums ${toneText(pct)}`}>{pct}%</span> : <span className="text-xs font-normal text-slate-400">sem teto</span>}
                </span>
                <label className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                  Teto
                  <input
                    defaultValue={limit > 0 ? maskBrlInput(String(limit)) : ""}
                    key={`${category}-${limit}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    aria-label={`Teto de ${category}`}
                    onBlur={(event) => {
                      const raw = event.target.value.trim();
                      const cents = raw === "" || raw === "0,00" ? 0 : parseBrlToCents(raw);
                      if (cents == null || cents === limit) return;
                      onBudget(category, cents);
                    }}
                    className="h-8 w-24 rounded-md border border-slate-300 bg-white px-2 text-right text-xs font-medium text-slate-900 tabular-nums outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                  />
                </label>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${toneBar(pct)}`} style={{ width: `${limit > 0 ? Math.min(100, pct) : 0}%` }} />
              </div>
              <p className="flex justify-between text-xs text-slate-500 tabular-nums">
                <span>Realizado {formatBrl(spentCents)}</span>
                {limit > 0 ? <span className={spentCents > limit ? "text-red-700" : ""}>{spentCents > limit ? "Excedido " : "Disponível "}{formatBrl(Math.abs(limit - spentCents))}</span> : null}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Até 80% do teto: dentro do previsto. De 80% a 100%: atenção. Acima de 100%: excedido.</p>
    </div>
  );
}

function toneText(pct: number): string {
  return pct > 100 ? "text-red-700" : pct >= 80 ? "text-amber-700" : "text-emerald-700";
}

function toneBar(pct: number): string {
  return pct > 100 ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-emerald-600";
}

function niceStep(raw: number): number {
  if (raw <= 0) return 100;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

function compactBrl(cents: number): string {
  const reais = cents / 100;
  const abs = Math.abs(reais);
  const sign = reais < 0 ? "−" : "";
  if (abs >= 1000) return `${sign}R$ ${(abs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `${sign}R$ ${abs.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

function periodTitle(ym: string): string {
  if (ym === "ALL") return "Todos os períodos";
  const [year, month] = ym.split("-");
  return `${MONTH_NAMES[Number(month) - 1]}/${year}`;
}

function shortYm(ym: string): string {
  const [year, month] = ym.split("-");
  return `${SHORT_MONTHS[Number(month) - 1]}/${year.slice(2)}`;
}

function signed(cents: number): string {
  return `${cents > 0 ? "+" : ""}${formatBrl(cents)}`;
}
