"use client";

import { neutral } from "@/lib/pocket";
import { EXPENSE_CATEGORIES, categoryColor } from "@/lib/categories";
import { maskBrlInput, type FinanceEntry, type MonthLedgerRow } from "@/lib/finance";
import { formatBrl, parseBrlToCents } from "@/lib/money";

import type { AccumulateSettings } from "@/lib/finance";
import { useState } from "react";
import { toast } from "sonner";
import { CategoryStamp, amount } from "./dashboard";

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const SHORT_MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export function MonthlyReport({
  ledger,
  selectedYm,
  settings,
  save,
  onPickMonth,
  busy,
}: {
  ledger: MonthLedgerRow[];
  selectedYm: string;
  settings: AccumulateSettings;
  save: (s: AccumulateSettings) => void;
  onPickMonth: (month: string) => void;
  busy: boolean;
}) {
  const ruleLabel = !settings.enabled
    ? "Acúmulo desativado"
    : settings.mode === "positive_only"
      ? "Somente meses positivos"
      : "Saldo líquido contínuo";
  const rows = selectedYm === "ALL" ? ledger : ledger.filter((row) => row.ym === selectedYm);
  const income = rows.reduce((n, r) => n + r.incomeAll, 0);
  const count = rows.reduce((n, r) => n + r.incomeCount, 0);
  const expense = rows.reduce((n, r) => n + r.expenseAll, 0);
  const point = selectedYm === "ALL" ? ledger.at(-1) : ledger.find((row) => row.ym === selectedYm);
  return (
    <section className="pnl reports">
      <div className="panelhead">
        <h2>Acúmulo automático entre meses</h2>
        <label className="inline-row">
          <input
            type="checkbox"
            disabled={busy}
            checked={settings.enabled}
            onChange={(e) => save({ ...settings, enabled: e.target.checked })}
          />
          Ativar acúmulo
        </label>
      </div>
      <div className="rules">
        <p>Este relatório segue a regra de acúmulo escolhida. A reserva só muda em Movimentar.</p>
        <select
          aria-label="Regra de acúmulo"
          disabled={busy || !settings.enabled}
          value={settings.mode}
          onChange={(e) => save({ ...settings, mode: e.target.value as AccumulateSettings["mode"] })}
        >
          <option value="positive_only">Somar apenas meses positivos</option>
          <option value="continuous_net">Saldo líquido contínuo</option>
        </select>
        <select
          aria-label="Status considerado"
          disabled={busy}
          value={settings.scope}
          onChange={(e) => save({ ...settings, scope: e.target.value as AccumulateSettings["scope"] })}
        >
          <option value="all">Pagos e pendentes</option>
          <option value="paid_only">Somente pagos e recebidos</option>
        </select>
      </div>
      <div className="gf-result">
        <span>{periodTitle(selectedYm)}</span>
        <span>
          {count} {count === 1 ? "receita" : "receitas"} <b>{formatBrl(income)}</b>
        </span>
        <span>
          Saídas <b>{formatBrl(expense)}</b>
        </span>
        <span>
          Renda comprometida <b>{income ? Math.round((expense * 100) / income) + "%" : "—"}</b>
        </span>
      </div>
      {point && (
        <div className="gf-result">
          <span>{periodTitle(point.ym)}</span>
          <span>
            Saldo anterior <b>{formatBrl(point.carriedBalance)}</b>
          </span>
          <span>
            Resultado <b>{signed(point.netEffective)}</b>
          </span>
          <span>
            Acumulado <b>{formatBrl(point.accumulatedBalance)}</b>
          </span>
        </div>
      )}
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" />
              Resultado do mês
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-blue-700" />
              Saldo acumulado
            </span>
          </div>
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600">
            {ruleLabel}
          </span>
        </div>
        <div className="sm:hidden">
          <EvolutionChart rows={ledger} selectedYm={selectedYm} width={340} height={220} />
        </div>
        <div className="hidden sm:block">
          <EvolutionChart rows={ledger} selectedYm={selectedYm} width={640} height={230} />
        </div>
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
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                    Sem lançamentos para mostrar a evolução.
                  </td>
                </tr>
              ) : (
                ledger.map((row) => {
                  const current = row.ym === selectedYm;
                  return (
                    <tr key={row.ym} className={`${current ? "bg-blue-50/70" : "hover:bg-slate-50"}`}>
                      <td
                        className={`px-3 py-2 whitespace-nowrap ${current ? "font-semibold text-blue-900" : "text-slate-700"}`}
                      >
                        {current ? (
                          <span
                            className="mr-2 inline-block h-3.5 w-0.5 translate-y-0.5 bg-blue-700"
                            aria-hidden
                          />
                        ) : null}
                        <button type="button" onClick={() => onPickMonth(row.ym)}>
                          <span className="sm:hidden">{shortYm(row.ym)}</span>
                          <span className="hidden sm:inline">{periodTitle(row.ym)}</span>
                        </button>
                      </td>
                      <td className="hidden px-3 py-2 text-right text-slate-600 sm:table-cell">
                        {formatBrl(row.incomeEffective)}
                      </td>
                      <td className="hidden px-3 py-2 text-right text-slate-600 sm:table-cell">
                        {formatBrl(row.expenseEffective)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right whitespace-nowrap ${row.netEffective < 0 ? "text-red-700" : "text-emerald-700"}`}
                      >
                        {signed(row.netEffective)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${row.accumulatedBalance < 0 ? "text-red-700" : "text-slate-900"}`}
                      >
                        {formatBrl(row.accumulatedBalance)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function EvolutionChart({
  rows,
  selectedYm,
  width,
  height,
}: {
  rows: MonthLedgerRow[];
  selectedYm: string;
  width: number;
  height: number;
}) {
  if (rows.length === 0)
    return <p className="py-12 text-center text-sm text-slate-500">Sem meses para o gráfico.</p>;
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
  const line = rows
    .map(
      (row, index) =>
        `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(1)} ${yAt(row.accumulatedBalance).toFixed(1)}`,
    )
    .join(" ");
  const labelEvery = Math.ceil(rows.length / (width < 500 ? 6 : 12));
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label="Gráfico da evolução do saldo acumulado"
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={yAt(tick)}
            y2={yAt(tick)}
            stroke={tick === 0 ? "#94a3b8" : "#e2e8f0"}
            strokeDasharray={tick === 0 ? undefined : "3 3"}
          />
          <text x={pad.left - 8} y={yAt(tick) + 4} textAnchor="end" fontSize={10} fill="#64748b">
            {compactBrl(tick)}
          </text>
        </g>
      ))}
      {rows.map((row, index) => {
        const top = yAt(Math.max(row.netEffective, 0));
        const h = Math.max(Math.abs(yAt(row.netEffective) - zero), 1);
        const current = row.ym === selectedYm;
        const fill =
          row.netEffective < 0 ? (current ? "#b91c1c" : "#fca5a5") : current ? "#475569" : "#cbd5e1";
        return (
          <rect
            key={row.ym}
            x={xAt(index) - barW / 2}
            y={row.netEffective >= 0 ? top : zero}
            width={barW}
            height={h}
            rx={2}
            fill={fill}
          />
        );
      })}
      <path d={line} fill="none" stroke="#1d4ed8" strokeWidth={2.25} strokeLinejoin="round" />
      {rows.map((row, index) => (
        <g key={`${row.ym}-p`}>
          <circle
            cx={xAt(index)}
            cy={yAt(row.accumulatedBalance)}
            r={3.5}
            fill="#fff"
            stroke="#1d4ed8"
            strokeWidth={2}
          />
          {index % labelEvery === 0 ? (
            <text
              x={xAt(index)}
              y={height - 8}
              textAnchor="middle"
              fontSize={10}
              fill={row.ym === selectedYm ? "#0f172a" : "#64748b"}
              fontWeight={row.ym === selectedYm ? 600 : 400}
            >
              {shortYm(row.ym)}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}

export function CategorySplit({ spent }: { spent: Map<string, number> }) {
  const slices = [...spent.entries()].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  const total = slices.reduce((sum, [, value]) => sum + value, 0);
  if (total === 0)
    return (
      <p className="px-4 py-16 text-center text-sm text-slate-500">Nenhuma despesa lançada neste período.</p>
    );
  const stops = slices.reduce<{ parts: string[]; cursor: number }>(
    (acc, [category, value]) => {
      const next = acc.cursor + (value / total) * 100;
      return { parts: [...acc.parts, `${categoryColor(category)} ${acc.cursor}% ${next}%`], cursor: next };
    },
    { parts: [], cursor: 0 },
  ).parts;
  return (
    <div className="grid items-center gap-6 p-4 sm:grid-cols-[auto_1fr]">
      <div
        className="relative mx-auto size-44 shrink-0 rounded-full"
        style={{ background: `conic-gradient(${stops.join(",")})` }}
        aria-hidden
      >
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
              <td className="py-2">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span
                    className="size-2.5 rounded-sm"
                    style={{ backgroundColor: categoryColor(category) }}
                  />
                  {category}
                </span>
              </td>
              <td className="py-2 text-right text-slate-900">{formatBrl(value)}</td>
              <td className="py-2 text-right text-slate-500">
                {((value / total) * 100).toFixed(1).replace(".", ",")}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
  if (abs >= 1000)
    return `${sign}R$ ${(abs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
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

export function BudgetPanel({
  entries,
  budgets,
  months,
  hidden,
  save,
  busy,
}: {
  entries: FinanceEntry[];
  budgets: Record<string, number>;
  months: number;
  hidden: boolean;
  save: (category: string, limit: number) => Promise<boolean>;
  busy: boolean;
}) {
  const [view, setView] = useState<"budget" | "category">("budget");
  const [editing, setEditing] = useState("");
  const [value, setValue] = useState("");
  const spent = new Map<string, number>(),
    paid = new Map<string, number>();
  for (const e of entries) {
    if (neutral(e.category) || e.kind !== "expense") continue;
    spent.set(e.category, (spent.get(e.category) ?? 0) + e.amountCents);
    if (e.status === "pago") paid.set(e.category, (paid.get(e.category) ?? 0) + e.amountCents);
  }
  const cats = [...new Set([...EXPENSE_CATEGORIES, ...Object.keys(budgets), ...spent.keys()])];
  const money = (n: number) => amount(n, hidden);
  let target = 0,
    actual = 0,
    pending = 0;
  for (const c of cats) {
    if (budgets[c] > 0) {
      target += budgets[c] * months;
      actual += paid.get(c) ?? 0;
      pending += (spent.get(c) ?? 0) - (paid.get(c) ?? 0);
    }
  }
  return (
    <>
      <section className="pnl">
        <div className="filters">
          <button aria-pressed={view === "budget"} onClick={() => setView("budget")}>
            Limites mensais
          </button>
          <button aria-pressed={view === "category"} onClick={() => setView("category")}>
            Por categoria
          </button>
        </div>
        {view === "category" ? (
          hidden ? (
            <div className="nada">Valores ocultos</div>
          ) : (
            <CategorySplit spent={spent} />
          )
        ) : (
          <>
            <div className="gf-result">
              <span>
                Orçado <b>{money(target)}</b>
              </span>
              <span>
                Pago <b>{money(actual)}</b>
              </span>
              <span>
                Pendente <b>{money(pending)}</b>
              </span>
              {target > 0 && (
                <span>
                  {actual + pending > target ? "Excedido" : "Restam"}{" "}
                  <b>{money(Math.abs(target - actual - pending))}</b>
                </span>
              )}
              <span>
                Comprometido{" "}
                <b>{hidden ? "••" : target ? Math.round(((actual + pending) * 100) / target) + "%" : "—"}</b>
              </span>
            </div>
            <p className="budget-note">
              Totais das categorias com teto{months > 1 ? " em " + months + " meses" : ""}. A partir de 80% o
              limite pede atenção. Use zero para remover um teto mensal.
            </p>
          </>
        )}
      </section>
      {view === "budget" && (
        <section className="budget">
          {cats.map((cat) => {
            const used = spent.get(cat) ?? 0,
              done = paid.get(cat) ?? 0,
              monthly = budgets[cat] ?? 0,
              limit = monthly * months;
            const pct = limit ? (100 * used) / limit : 0;
            return (
              <div key={cat} className="pnl limit">
                <div className="line1">
                  <CategoryStamp category={cat} />
                  {cat}
                  <button
                    className="textact"
                    disabled={busy || hidden}
                    aria-label={"Editar teto de " + cat}
                    onClick={() => {
                      setEditing(cat);
                      setValue(monthly ? maskBrlInput(String(monthly)) : "");
                    }}
                  >
                    {monthly ? "Teto " + money(monthly) : "Definir teto"}
                  </button>
                </div>
                {editing === cat && !hidden && (
                  <form
                    className="gf-cap"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const next = /^0+([,.]0{1,2})?$/.test(value.trim()) ? 0 : parseBrlToCents(value);
                      if (next == null) return toast.error("Digite um valor válido ou zero para remover.");
                      if (await save(cat, next)) setEditing("");
                    }}
                  >
                    <input
                      inputMode="decimal"
                      aria-label={"Teto mensal de " + cat}
                      placeholder="0,00"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      required
                    />
                    <button className="primary" disabled={busy}>
                      Salvar
                    </button>
                    <button type="button" className="textact" onClick={() => setEditing("")}>
                      Cancelar
                    </button>
                  </form>
                )}
                <div className="track">
                  {!hidden && limit > 0 && (
                    <>
                      <span
                        style={{ width: Math.min(100, (done * 100) / limit) + "%", background: "#255ae9" }}
                      />
                      <span
                        style={{
                          width: Math.min(100, ((used - done) * 100) / limit) + "%",
                          background: "#f1b03c",
                        }}
                      />
                    </>
                  )}
                </div>
                <div className="footline">
                  <span>Pago {money(done)}</span>
                  <span className="due">Pendente {money(used - done)}</span>
                </div>
                {!hidden && limit > 0 && (
                  <div className={"cap-status " + (pct > 100 ? "negative" : pct >= 80 ? "due" : "")}>
                    {pct > 100 ? "Excedido em " : pct >= 80 ? "Atenção · Restam " : "Disponível "}
                    {money(Math.abs(limit - used))} · {Math.round(pct)}%
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </>
  );
}
