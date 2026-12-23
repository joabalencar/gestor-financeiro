"use client";
import { useId } from "react";
import { ChevronRight } from "lucide-react";
import { todayIso, monthBounds } from "@/lib/months";
import { categoryColor } from "@/lib/categories";
import type { FinanceEntry } from "@/lib/finance";
import { neutral, flow } from "@/lib/pocket";
import { amount, shortMonth } from "./dashboard";

type ChartProps = { entries: FinanceEntry[]; hidden: boolean };
const percent = (p: number) => p.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 });
export function Spending({
  entries,
  budgets,
  months,
  hidden,
  showBudget,
}: ChartProps & { budgets: Record<string, number>; months: number; showBudget: () => void }) {
  const groups = new Map<string, number>();
  let committed = 0,
    total = 0;
  for (const e of entries) {
    if (e.kind !== "expense" || neutral(e.category)) continue;
    if (budgets[e.category] > 0) committed += e.amountCents;
    if (e.status !== "pago") continue;
    groups.set(e.category, (groups.get(e.category) ?? 0) + e.amountCents);
    total += e.amountCents;
  }
  const cap = Object.values(budgets).reduce((n, v) => n + v, 0) * months;
  const shares = [...groups]
    .sort((a, b) => b[1] - a[1])
    .map(([cat, v]) => ({ cat, v, color: categoryColor(cat), fraction: v / total }));
  const stops = shares.map(({ fraction, color }, i) => {
    const start = shares.slice(0, i).reduce((n, s) => n + s.fraction, 0) * 100;
    const end = start + fraction * 100;
    return color + " " + start + "% " + end + "%";
  });
  const ratio = cap ? committed / cap : 0;
  return (
    <section className="block">
      <div className="split">
        <h2>Gastos por categoria</h2>
        <button className="link" onClick={showBudget}>
          Orçamento <ChevronRight className="i" />
        </button>
      </div>
      {hidden || !total ? (
        <p className="blank">{hidden ? "Valores ocultos" : "Nenhuma despesa paga neste período."}</p>
      ) : (
        <div className="donwrap">
          <div className="don" style={{ background: "conic-gradient(" + stops.join(",") + ")" }}>
            <div className="don-center">
              <span className="tiny">Total pago</span>
              <b>{amount(total, false)}</b>
            </div>
          </div>
          <div className="keylist">
            {shares.map(({ cat, fraction, color }) => (
              <div className="keylist-row" key={cat}>
                <span className="row">
                  <span className="dot" style={{ background: color }} />
                  {cat}
                </span>
                <b>{percent(fraction)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      {!hidden && (
        <div className="cap">
          {!cap ? (
            <button className="link" onClick={showBudget}>
              Definir limites de gastos <ChevronRight className="i" />
            </button>
          ) : (
            <>
              <div className="split">
                <span>Orçamento {months > 1 ? "do período" : "mensal"}</span>
                <strong>{percent(ratio)} usado</strong>
              </div>
              <div className="track">
                <span
                  style={{
                    width: Math.min(100, ratio * 100) + "%",
                    background: ratio > 1 ? "var(--red)" : ratio >= 0.8 ? "var(--gold)" : "var(--strongblue)",
                  }}
                />
              </div>
              <div className="split tiny">
                <span>Limites de {amount(cap, false)}</span>
                <b className={ratio > 1 ? "neg" : ratio >= 0.8 ? "warn" : "pos"}>
                  {ratio > 1 ? "Excesso de " : "Restam "}
                  {amount(Math.abs(cap - committed), false)}
                </b>
              </div>
              <small className="tiny">Inclui pendências das categorias com limite.</small>
            </>
          )}
        </div>
      )}
    </section>
  );
}

// The chart uses the ledger history, never projects the latest Inter snapshot into older dates.
export function WealthChart({
  entries,
  opening,
  period,
  hidden,
}: ChartProps & { period: string; opening: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const today = todayIso();
  if (hidden || period === "ALL" || period > today.slice(0, 7)) return null;
  const end =
    period === today.slice(0, 7)
      ? Number(today.slice(-2))
      : new Date(Date.parse(monthBounds(period).end) - 86400000).getUTCDate();
  const changes = Array<number>(end + 1).fill(0);
  for (const e of entries)
    if (e.status === "pago" && e.occurredOn <= today) changes[Number(e.occurredOn.slice(-2))] += flow(e);
  const points = [opening];
  for (let d = 1; d <= end; d++) points.push(points[d - 1] + changes[d]);
  const low = Math.min(0, ...points),
    high = Math.max(0, ...points);
  if (high === low) return <div className="blank">Sem variação patrimonial no período.</div>;
  const scale = (v: number) => 95 - ((v - low) * 90) / (high - low);
  const coord = (i: number) => (i * 100) / end;
  const path = points
    .map((v, i) =>
      i === 0
        ? "M0 " + scale(v)
        : "C" +
          [coord(i - 0.6), scale(points[i - 1]), coord(i - 0.4), scale(v), coord(i), scale(v)].join(" "),
    )
    .join(" ");
  const ticks = Array.from({ length: Math.min(end, 6) }, (_, i) =>
    Math.round(1 + ((end - 1) * i) / Math.max(1, Math.min(end, 6) - 1)),
  );
  const tick = (v: number) =>
    (v / 100).toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  return (
    <div className="history-plot">
      <div className="rule" />
      <div className="split charttop">
        Evolução do patrimônio
        <span className="tiny">
          Até {end} {shortMonth(period).toLowerCase()}
        </span>
      </div>
      <div className="chart">
        <div className="graphbox">
          <div className="axis">
            {[0, 1, 2, 3].map((i) => (
              <span key={i}>{tick(high - ((high - low) * i) / 3)}</span>
            ))}
          </div>
          <svg
            viewBox="0 0 100 100"
            role="img"
            preserveAspectRatio="none"
            aria-label={
              "Patrimônio calculado na planilha. Início " +
              amount(opening, false) +
              ". Fim " +
              amount(points[end], false)
            }
          >
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--bluecurve)" stopOpacity=".23" />
                <stop offset="1" stopColor="var(--bluecurve)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[5, 35, 65, 95].map((y) => (
              <path
                key={y}
                d={"M0 " + y + "H100"}
                vectorEffect="non-scaling-stroke"
                stroke="var(--line)"
                strokeDasharray="3 4"
              />
            ))}
            <path d={path + " L100 95H0Z"} fill={"url(#" + id + ")"} />
            <path
              d={path}
              fill="none"
              stroke="var(--bluecurve)"
              strokeLinecap="round"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span className="endpoint" style={{ top: scale(points[end]) + "%" }} />
          <div className="dateline">
            {ticks.map((d) => (
              <span key={d} style={{ left: coord(d) + "%" }}>
                {String(d).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
