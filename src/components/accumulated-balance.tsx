"use client";

import type { HistoryPoint } from "@/lib/ledger";
import { formatBrl } from "@/lib/money";
import { formatMonthLabel } from "@/lib/months";

function titleMonth(label: string): string {
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

export function AccumulatedBalance({ history, month }: { history: HistoryPoint[]; month: string }) {
  const latest = history.at(-1);
  const balance = latest?.balanceCents ?? 0;
  const label = formatMonthLabel(month);
  const peak = Math.max(...history.map((point) => Math.abs(point.balanceCents)), 1);

  return (
    <section className="grid gap-4" aria-label="Saldo acumulado">
      <div className="rounded-2xl border border-border bg-card px-4 py-5 sm:px-6">
        <p className="text-xs tracking-[0.18em] text-muted-foreground uppercase">Saldo acumulado até {label}</p>
        <p className={`mt-2 font-serif text-4xl tabular-nums sm:text-5xl ${balance < 0 ? "text-expense" : "text-income"}`}>
          {formatBrl(balance)}
        </p>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          {history.length === 0
            ? "Quando um mês fechar no positivo, essa sobra fica aqui e vai somando com os meses seguintes."
            : balance > 0
              ? "Este é o saldo positivo que foi sobrando: o resultado de cada mês entra no próximo."
              : balance === 0
                ? "Até este mês, o que entrou e o que saiu se anulam. Um mês no positivo passa a formar saldo."
                : "O acumulado está no vermelho. Um mês em que entrar mais do que sair reduz essa diferença."}
        </p>
      </div>

      {history.length === 0 ? null : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <h2 className="font-serif text-xl">Mês a mês</h2>
            <p className="text-sm text-muted-foreground">O resultado do mês soma no saldo que vem de antes.</p>
          </div>
          <ul className="divide-y divide-border">
            {history.map((point) => {
              const width = Math.max(4, Math.round((Math.abs(point.balanceCents) / peak) * 100));
              return (
                <li key={point.month} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1.1fr)_auto_auto] sm:items-center sm:gap-6">
                  <div>
                    <p className="font-medium">{titleMonth(formatMonthLabel(point.month))}</p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div
                        className={point.balanceCents < 0 ? "h-full bg-expense" : "h-full bg-income"}
                        style={{ width: `${point.balanceCents === 0 ? 0 : width}%` }}
                      />
                    </div>
                  </div>
                  <p className={`text-sm tabular-nums sm:text-right ${point.resultCents < 0 ? "text-expense" : "text-income"}`}>
                    <span className="mr-2 text-muted-foreground">No mês</span>
                    {point.resultCents > 0 ? "+" : ""}
                    {formatBrl(point.resultCents)}
                  </p>
                  <p className="font-serif text-lg tabular-nums sm:min-w-36 sm:text-right">
                    <span className="mr-2 text-sm text-muted-foreground sm:hidden">Acumulado</span>
                    {formatBrl(point.balanceCents)}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
