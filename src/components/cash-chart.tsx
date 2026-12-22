"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FinanceEntry } from "@/lib/finance";
import { flow } from "@/lib/pocket";
import { cashDelta, type SavedMove } from "@/lib/reserve";
import { formatBrl } from "@/lib/money";
import { todayIso } from "@/lib/months";

function scaleLabel(value: number) {
  const abs = Math.abs(value);
  const unit = abs >= 1e8 ? 1e8 : abs >= 1e5 ? 1e5 : 100;
  return (
    (value < 0 ? "−" : "") +
    "R$ " +
    (abs / unit).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) +
    (unit === 1e8 ? " mi" : unit === 1e5 ? " mil" : "")
  );
}

export function CashChart({
  opening,
  overdue,
  period,
  entries,
  moves,
  hidden,
}: {
  overdue: number;
  opening: number;
  period: string;
  entries: FinanceEntry[];
  moves: SavedMove[];
  hidden: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = new ResizeObserver(([box]) => {
      if (box.contentRect.width) setWidth(box.contentRect.width);
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  const now = todayIso();
  const ym = now.slice(0, 7);
  const last = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0)).getUTCDate();
  const today = period < ym ? last : period > ym ? 0 : Number(now.slice(-2));
  const deltas = new Map<number, number>();
  const add = (date: string, amount: number, paid: boolean) => {
    const due = Number(date.slice(-2));
    const day = paid ? Math.min(today, due) : Math.max(today + 1, due);
    deltas.set(day, (deltas.get(day) ?? 0) + amount);
  };
  if (overdue) add(period + "-01", -overdue, false);
  for (const e of entries) add(e.occurredOn, flow(e), e.status === "pago");
  for (const r of moves) if (cashDelta(r)) add(r.occurredOn, cashDelta(r), true);
  const end = deltas.has(last + 1) ? last + 1 : last;
  const days = Array.from(new Set([0, today, last, end, ...deltas.keys()])).sort((a, b) => a - b);
  const points = days.reduce<{ day: number; value: number }[]>((list, day) => {
    const previous = list.length ? list[list.length - 1].value : opening;
    list.push({ day, value: previous + (deltas.get(day) ?? 0) });
    return list;
  }, []);
  const min = Math.min(0, ...points.map((p) => p.value));
  const max = Math.max(0, ...points.map((p) => p.value));
  const raw = Math.max(1, (max - min) / 4);
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = Math.ceil(([1, 1.5, 2, 2.5, 3, 4, 5, 8, 10].find((n) => n * unit >= raw) ?? 10) * unit);
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(lo + step, Math.ceil(max / step) * step);
  const levels = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const left = Math.max(48, ...levels.map((v) => scaleLabel(v).length * 6.7 + 10));
  const right = width - (end > last ? 27 : 16);
  const x = (day: number) => left + (day / end) * (right - left);
  const y = (amount: number) => 16 + ((hi - amount) / (hi - lo)) * 149;
  const path = (part: typeof points) =>
    part
      .map(({ day, value }, i) => {
        if (!i) return "M" + x(day) + " " + y(value);
        const prev = part[i - 1],
          dx = (x(day) - x(prev.day)) * 0.38;
        return "C" + [x(prev.day) + dx, y(prev.value), x(day) - dx, y(value), x(day), y(value)].join(" ");
      })
      .join(" ");
  const solid = path(points.filter((p) => p.day <= today)),
    future = path(points.filter((p) => p.day >= today));
  const paid = points.find((p) => p.day === today)!.value;
  const forecast = points[points.length - 1].value;
  const current = period === ym;
  const ticks = (width < 380 ? [1, 8, 15, 22, end] : [1, 5, 10, 15, 20, 25, end]).filter(
    (d) => !current || Math.abs(x(d) - x(today)) > 35,
  );
  if (current) ticks.push(today);
  const tag = formatBrl(paid);
  const tagW = Math.max(84, tag.length * 6.8 + 14);
  const tx = Math.min(width - tagW - 1, Math.max(left, x(today) - tagW / 2));
  const ty = y(paid) < 53 ? y(paid) + 26 : y(paid) - 26;
  return (
    <section className="pnl graph">
      <div className="panelhead">
        <h2>Evolução do saldo</h2>
        <div className="legend">
          <span>
            <i />
            Realizado
          </span>
          <span>
            <i />
            Previsto
          </span>
        </div>
      </div>
      <div ref={ref} className="plot">
        {hidden || !deltas.size ? (
          <div className="nada">{hidden ? "Valores ocultos" : "Sem movimentações neste mês."}</div>
        ) : (
          <svg
            role="img"
            viewBox={"0 0 " + width + " 192"}
            aria-label={"Realizado " + formatBrl(paid) + ". Previsto " + formatBrl(forecast)}
          >
            <defs>
              <linearGradient x1="0" x2="0" y1="0" y2="1" id={id}>
                <stop stopColor="#255ae9" stopOpacity=".21" />
                <stop offset="1" stopColor="#255ae9" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {levels.map((v) => (
              <g key={v}>
                <path
                  d={"M" + left + " " + y(v) + "H" + right}
                  stroke="#dfe6f0"
                  strokeDasharray={v ? "3 4" : undefined}
                />
                <text x={left - 8} y={y(v) + 4} textAnchor="end">
                  {scaleLabel(v)}
                </text>
              </g>
            ))}
            {ticks.map((d) => (
              <text
                key={d}
                textAnchor="middle"
                className={d === today && current ? "spot" : ""}
                x={x(d)}
                y="186"
              >
                {current && d === today ? "Hoje" : d > last ? "Prev." : String(d).padStart(2, "0")}
              </text>
            ))}
            <g fill={"url(#" + id + ")"}>
              <path d={solid + " L" + x(today) + " " + y(0) + "H" + left + "Z"} />
              <path d={future + " L" + right + " " + y(0) + "H" + x(today) + "Z"} opacity=".45" />
            </g>
            {current && <path d={"M" + x(today) + " 16V165"} stroke="#86aaff" strokeDasharray="3 3" />}
            <g fill="none" stroke="#255ae9" strokeWidth="2.6" strokeLinecap="round">
              <path d={solid} />
              <path d={future} strokeDasharray="5 6" opacity=".8" />
              {end > today && <circle cx={right} cy={y(forecast)} r="4" fill="#fff" strokeWidth="2" />}
            </g>
            <circle cx={x(today)} cy={y(paid)} r="8" fill="#255ae9" opacity=".14" />
            <circle cx={x(today)} cy={y(paid)} r="5" fill="#255ae9" stroke="#fff" strokeWidth="2" />
            {current && width > 260 && (
              <g>
                <rect x={tx} y={ty - 13} width={tagW} height="24" rx="7" fill="#101e37" />
                <text
                  x={tx + tagW / 2}
                  y={ty + 3}
                  style={{ fill: "white", fontWeight: 600 }}
                  textAnchor="middle"
                >
                  {tag}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
