"use client";
import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Wallet,
  ChevronRight,
  Eye,
  EyeOff,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Clock3,
  Check,
  TriangleAlert,
} from "lucide-react";
import type { FinanceEntry } from "@/lib/finance";
import { todayIso } from "@/lib/months";
import { formatBrl } from "@/lib/money";
import type { SavedMove, Summary } from "@/lib/reserve";
import { reserveDelta } from "@/lib/reserve";
import { neutral, REFUND } from "@/lib/pocket";
import { amount, shortMonth, dateBr, CategoryStamp, origin } from "./dashboard";
import { Modal } from "./finance-forms";
import { Spending, WealthChart } from "./overview-charts";
import { interTime, markPassportVisit, type InterTimes } from "./inter-time";

export type InterBalance = InterTimes & { balance: number; last: string; warning: boolean; active: boolean };
type Props = {
  period: string;
  entries: FinanceEntry[];
  moves: SavedMove[];
  summary: Summary;
  bank: InterBalance | null;
  refreshingInter: boolean;
  refreshInter: () => void;
  hidden: boolean;
  budgets: Record<string, number>;
  months: number;
  previous: Summary | null;
  openEntry: (entry: FinanceEntry) => void;
  openPocket: () => void;
  openMove: () => void;
  openInter: () => void;
  showList: (due: boolean) => void;
  showBudget: () => void;
  showEvolution: () => void;
  toggleHidden: () => void;
};
function dueWhen(day: string, today: string) {
  const delta = Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
  return delta < 0 ? "Em atraso" : delta === 0 ? "Hoje" : delta === 1 ? "Amanhã" : "Em " + delta + " dias";
}
export function Overview({
  period,
  entries,
  moves,
  summary: g,
  bank,
  refreshingInter,
  refreshInter,
  hidden,
  budgets,
  months,
  previous,
  openEntry,
  openPocket,
  openMove,
  openInter,
  showList,
  showBudget,
  showEvolution,
  toggleHidden,
}: Props) {
  const [detail, setDetail] = useState<"summary" | "wealth" | null>(null);
  const today = todayIso(),
    current = period === today.slice(0, 7),
    all = period === "ALL";
  const snapshot = current ? bank : null;
  const account = snapshot?.balance ?? g.account;
  const total = account + g.pig + (snapshot ? 0 : g.reserve);
  const money = (v: number) => amount(v, hidden);
  const pending = g.pending + g.overdue;
  const due = entries
    .filter((e) => e.status === "pendente" && e.kind === "expense" && !neutral(e.category))
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  const latest = entries.filter((e) => e.status === "pago").slice(0, 3);
  const startReserve = g.reserve - moves.reduce((sum, m) => sum + reserveDelta(m), 0);
  const warn = snapshot && (!snapshot.active || snapshot.warning);
  const bankDetail = () => (snapshot ? openInter() : setDetail("summary"));
  const details = (label: string, value: number) => (
    <p>
      <span>{label}</span>
      <strong>{money(value)}</strong>
    </p>
  );
  return (
    <div className="gf-overview">
      <section className="wallet" aria-label="Saldos">
        <div className="hero">
          <div className="split">
            <div className="row account-name">
              {snapshot ? (
                <>
                  <span className="bank-tag">inter</span>Saldo em conta
                </>
              ) : (
                <>
                  <Wallet className="i" />
                  Conta na planilha
                </>
              )}
            </div>
            <button
              className="eye"
              onClick={toggleHidden}
              aria-pressed={hidden}
              aria-label={hidden ? "Mostrar valores" : "Ocultar valores"}
            >
              {hidden ? <EyeOff className="i" /> : <Eye className="i" />}
            </button>
          </div>
          <button className="hero-value" onClick={bankDetail}>
            <small>{!hidden && account < 0 ? "− " : ""}R$</small>
            {hidden ? "••••" : formatBrl(Math.abs(account)).slice(2).trim()}
          </button>
          <div className="balance-actions">
            <button className="refreshed" onClick={bankDetail}>
              {snapshot ? (
                <>
                  {warn ? (
                    <TriangleAlert className="i" />
                  ) : snapshot.bankAt && snapshot.liveResult === "ok" ? (
                    <CheckCircle2 className="i" />
                  ) : (
                    <Clock3 className="i" />
                  )}
                  {!snapshot.active ? "Pausada · " : snapshot.warning ? "Revisar · " : ""}
                  {snapshot.bankAt
                    ? "Inter · " + interTime(snapshot.bankAt)
                    : snapshot.passportAt
                      ? "Passport · " + interTime(snapshot.passportAt)
                      : "Consulta · " + interTime(snapshot.last)}
                  <ChevronRight className="i" />
                </>
              ) : (
                <>
                  <Clock3 className="i" />
                  {all
                    ? "Todos os períodos"
                    : current
                      ? "Saldo calculado"
                      : period < today.slice(0, 7)
                        ? "Fechamento do mês"
                        : "Lançamentos efetuados"}
                  <ChevronRight className="i" />
                </>
              )}
            </button>
            {snapshot?.active && (
              <button
                className="inter-refresh"
                disabled={refreshingInter}
                aria-label="Atualizar saldo e extrato do Inter"
                aria-busy={refreshingInter}
                onClick={refreshInter}
              >
                <RefreshCw className={refreshingInter ? "i animate-spin" : "i"} />
                {refreshingInter ? "Consultando" : "Atualizar"}
              </button>
            )}
          </div>
          {snapshot?.active && snapshot.liveResult && snapshot.liveResult !== "ok" && (
            <div className="passport-help">
              <span>Atualize o Inter no Passport e volte aqui para sincronizar.</span>
              <a
                href="https://passport.pluggy.ai/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={markPassportVisit}
              >
                Abrir Passport <ArrowUpRight aria-hidden className="i" />
              </a>
            </div>
          )}
        </div>
        <button className="block minor" onClick={openPocket}>
          <span className="art pig-art" />
          <span>
            <span className="itemlabel">Meu Porquinho</span>
            <strong className={g.pig < 0 ? "neg" : ""}>{money(g.pig)}</strong>
          </span>
          <span className="to">
            <ArrowUpRight className="i" />
          </span>
        </button>
        <button className="block minor" onClick={() => setDetail("wealth")}>
          <span className="art assets-art" />
          <span>
            <span className="itemlabel">Patrimônio total</span>
            <strong>{money(total)}</strong>
          </span>
          <span className="to">
            <ArrowUpRight className="i" />
          </span>
        </button>
      </section>
      {g.pig < 0 && !hidden && (
        <button className="warning-note" onClick={openPocket}>
          Confira o saldo inicial do Porquinho e os resgates. <ChevronRight className="i" />
        </button>
      )}
      <div className="twocol financial">
        <section className="block monthly">
          <div className="split">
            <h2>{all ? "Resumo geral" : "Resumo do mês"}</h2>
            <button className="link" onClick={() => setDetail("summary")}>
              Detalhes <ChevronRight className="i" />
            </button>
          </div>
          <div className="metrics">
            <div>
              <div className="row metaname">
                <ArrowDownLeft className="i pos" />
                Entradas
              </div>
              <b>{money(g.income)}</b>
            </div>
            <div>
              <div className="row metaname">
                <ArrowUpRight className="i neg" />
                {g.refunds ? "Saídas líquidas" : "Saídas"}
              </div>
              <b>{money(g.paid)}</b>
            </div>
            <div>
              <div className="row metaname">
                <Wallet className="i blue" />
                Previsto
              </div>
              <b className={g.forecast < 0 ? "neg" : ""}>{money(g.forecast)}</b>
            </div>
          </div>
          <div className="mobiletotals">
            <span>Previsão de fechamento</span>
            <strong className={g.forecast < 0 ? "neg" : ""}>{money(g.forecast)}</strong>
          </div>
          <WealthChart period={period} hidden={hidden} opening={g.opening + startReserve} entries={entries} />
          {(all || period > today.slice(0, 7)) && (
            <div className="period-info">
              {details("Entradas com previsão", g.income + g.expected)}
              {details("Saídas com previsão", g.paid + pending)}
              <button className="link" onClick={showEvolution}>
                Ver evolução <ChevronRight className="i" />
              </button>
            </div>
          )}
        </section>
        <Spending
          entries={entries}
          budgets={budgets}
          hidden={hidden}
          months={months}
          showBudget={showBudget}
        />
      </div>
      <div className="twocol activity">
        <section className="block listblock recent">
          <div className="split">
            <h2>Últimas movimentações</h2>
            <button onClick={() => showList(false)} className="link">
              Ver todas <ChevronRight className="i" />
            </button>
          </div>
          {latest.length ? (
            <div className="records">
              {latest.map((e) => {
                const internal = neutral(e.category),
                  income = e.kind === "income",
                  refund = e.category === REFUND;
                return (
                  <button className="record" key={e.id} onClick={() => openEntry(e)}>
                    <CategoryStamp category={e.category} income={income} />
                    <span className="words">
                      <span>{e.description}</span>
                      <small className="tiny">
                        {all
                          ? dateBr(e.occurredOn)
                          : e.occurredOn.slice(-2) + " " + shortMonth(e.occurredOn).toLowerCase()}{" "}
                        · <span className="category-text">{e.category} · </span>
                        {origin(e)}
                      </small>
                    </span>
                    <span className={"value " + (internal ? "violet" : income || refund ? "pos" : "neg")}>
                      {internal && <ArrowLeftRight size={13} />}
                      {amount(
                        income || internal ? e.amountCents : -e.amountCents,
                        hidden,
                        !internal && income,
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="blank">Nenhum lançamento efetivado.</p>
          )}
        </section>
        <section className="block payments listblock">
          <div className="split">
            <h2>Próximos pagamentos</h2>
            <button className="link" onClick={() => showList(true)}>
              Ver todos <ChevronRight className="i" />
            </button>
          </div>
          {due.length ? (
            <div className="records">
              {due.slice(0, 3).map((e) => (
                <button className="record" key={e.id} onClick={() => openEntry(e)}>
                  <span className="stamp day">
                    <b>{e.occurredOn.slice(-2)}</b>
                    {shortMonth(e.occurredOn).toUpperCase()}
                  </span>
                  <span className="words">
                    <span>{e.description}</span>
                    <small className={e.occurredOn < today ? "neg" : "tiny"}>
                      {current ? dueWhen(e.occurredOn, today) : dateBr(e.occurredOn)}
                      {/\(\d+\/\d+\)$/.test(e.description) ? (
                        " · Mensal"
                      ) : (
                        <span className="category-text"> · {e.category}</span>
                      )}
                    </small>
                  </span>
                  <span className="value">{money(e.amountCents)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="blank">
              <Check size={16} />
              Sem pagamentos pendentes no período
            </p>
          )}
          {pending > 0 && (
            <div className="total-line">
              <span>{g.overdue ? "Total com pendências anteriores" : "Total a pagar"}</span>
              <b>{money(pending)}</b>
            </div>
          )}
        </section>
      </div>
      <div className="quick">
        <button onClick={openMove}>
          <ShieldCheck className="i" />
          Reserva acumulada <b>{money(g.reserve)}</b>
          <span className="link">Movimentar</span>
          <ChevronRight className="i" />
        </button>
        <button onClick={openPocket}>
          <Wallet className="i" />
          Conferir saldos <ChevronRight className="i" />
        </button>
      </div>
      {detail && (
        <Modal
          title={detail === "wealth" ? "Patrimônio total" : "Resumo da planilha"}
          close={() => setDetail(null)}
        >
          <div className="gf-fields">
            {detail === "wealth" ? (
              <>
                <div className="gf-impact">
                  {details(snapshot ? "Inter · Última consulta" : "Conta na planilha", account)}
                  {details("Porquinho calculado", g.pig)}
                  {!snapshot && details("Reserva acumulada", g.reserve)}
                  {details("Patrimônio total", total)}
                </div>
                <p className="gf-note">
                  {snapshot
                    ? "A conta corrente vem da última consulta à Pluggy. O Porquinho é calculado pelos lançamentos. A reserva da planilha não é somada de novo ao saldo do banco."
                    : "Total calculado com os lançamentos da planilha até o período escolhido."}
                </p>
                <button
                  className="gf-outline"
                  onClick={() => {
                    setDetail(null);
                    openPocket();
                  }}
                >
                  Conferir saldos
                </button>
                <button
                  className="gf-outline"
                  onClick={() => {
                    setDetail(null);
                    openMove();
                  }}
                >
                  Movimentar reserva · {money(g.reserve)}
                </button>
              </>
            ) : (
              <>
                <div className="gf-impact">
                  {snapshot && details("Saldo informado pelo Inter", snapshot.balance)}
                  {details("Conta na planilha", g.account)}
                  {details("Meu Porquinho", g.pig)}
                  {details("Disponível na planilha", g.net)}
                </div>
                <p className="gf-note">
                  O disponível inclui o Porquinho. Aplicações e resgates são transferências internas. A
                  previsão considera os lançamentos da planilha.
                </p>
                <div className="gf-impact">
                  {details("Entradas", g.income)}
                  {details("Pago líquido", g.paid)}
                  {!!g.refunds && details("Estornos abatidos", g.refunds)}
                  {!!g.transfer && details("Transferências da reserva", g.transfer)}
                  {details("A pagar no período", g.pending)}
                  {!!g.overdue && details("Pendências anteriores", g.overdue)}
                  {details("Livre após contas", g.free)}
                  {details("A receber", g.expected)}
                  {details("Saldo previsto", g.forecast)}
                </div>
                {previous && (
                  <p className="gf-note">Saídas líquidas do mês anterior inteiro · {money(previous.paid)}</p>
                )}
                <button
                  className="gf-submit"
                  onClick={() => {
                    setDetail(null);
                    showEvolution();
                  }}
                >
                  Ver evolução
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
