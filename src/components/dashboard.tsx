"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  ShieldCheck,
  ChevronRight,
  ArrowRight,
  Clock3,
  Repeat,
  Check,
  ShoppingCart,
  Car,
  Heart,
  Bolt,
  House,
  BriefcaseBusiness,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { formatBrl } from "@/lib/money";
import type { FinanceEntry } from "@/lib/finance";
import { neutral, label, REFUND } from "@/lib/pocket";
import type { SavedMove, Summary } from "@/lib/reserve";
import { CashChart } from "./cash-chart";

export function Logo() {
  return (
    <div className="brand">
      <svg className="logo" viewBox="0 0 36 36" aria-hidden>
        <rect width="36" height="36" rx="10" fill="#255ae9" />
        <path d="M7 21.5 16 12l5.2 5.4L29 9v6.3l-7.8 8.2-5.2-5.2-9 9.3Z" fill="#fff" />
        <path d="m17 26 4.2 4L29 22v-4l-7.8 8-2.2-2Z" fill="#6fe0ff" />
      </svg>
      Gestor Financeiro
    </div>
  );
}

export const monthNames = [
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
export const shortMonth = (iso: string) => monthNames[Number(iso.slice(5, 7)) - 1]?.slice(0, 3);
export const dateBr = (iso: string) => iso.split("-").reverse().join("/");
export function amount(cents: number, hidden: boolean, plus = false) {
  return hidden ? "R$ ••••" : (cents < 0 ? "− " : plus ? "+ " : "") + formatBrl(Math.abs(cents));
}
function Waves() {
  return (
    <svg className="wave" viewBox="0 0 346 164" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="gf-waves">
          <stop offset="0" stopColor="#3988ff" stopOpacity=".04" />
          <stop offset=".47" stopColor="#5caaff" stopOpacity=".15" />
          <stop offset="1" stopColor="#6bf0ff" stopOpacity=".64" />
        </linearGradient>
      </defs>
      <g stroke="url(#gf-waves)" fill="none" strokeWidth=".78">
        {Array.from({ length: 34 }, (_, i) => (
          <path
            key={i}
            d={
              "M-10 " +
              (142 + i * 1.35) +
              " C76 " +
              (92 + i * 3.2) +
              " 101 " +
              (203 - i * 0.8) +
              " 193 " +
              (114 + i * 0.7) +
              " S273 " +
              (78 + i * 1.55) +
              " 379 " +
              (-19 + i * 4.4)
            }
          />
        ))}
        <g opacity=".78">
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={i}
              d={
                "M62 " +
                (173 + i * 1.5) +
                " Q157 " +
                (64 + i * 4) +
                " 229 " +
                (101 + i * 3) +
                " T375 " +
                (28 + i * 1.05)
              }
            />
          ))}
        </g>
      </g>
    </svg>
  );
}
const cats: Record<string, [LucideIcon, string]> = {
  Moradia: [House, "blue-ui"],
  Alimentação: [ShoppingCart, "purpleink"],
  Transporte: [Car, "blue-ui"],
  Saúde: [Heart, "redink"],
  "Contas Fixas": [Bolt, "amber"],
};
function Stamp({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span
      className="stamp"
      style={{
        color: "var(--" + tone + ")",
        background: "color-mix(in srgb, var(--" + tone + ") 10%, white)",
      }}
    >
      <Icon className="gi" />
    </span>
  );
}
export function CategoryStamp({ category, income = false }: { category: string; income?: boolean }) {
  const [icon, tone] = income
    ? ([BriefcaseBusiness, "jade"] as const)
    : (cats[category] ?? [ShoppingBag, "sub"]);
  return <Stamp icon={icon} tone={tone} />;
}
export function EntryItem({
  entry: e,
  all,
  hidden,
  open,
  toggle,
  busy,
}: {
  entry: FinanceEntry;
  all: boolean;
  hidden: boolean;
  open: () => void;
  toggle?: () => void;
  busy?: boolean;
}) {
  const date = all
    ? dateBr(e.occurredOn)
    : e.occurredOn.slice(-2) + " " + shortMonth(e.occurredOn).toLowerCase();
  const paid = e.status === "pago",
    income = e.kind === "income";
  const internal = neutral(e.category) || e.category === REFUND;
  const status = paid && internal ? label(e) : paid ? (income ? "Recebido" : "Pago") : "Pendente";
  return (
    <div className={internal ? "item internal-row" : "item"}>
      <button
        className="item-open"
        aria-label={
          e.description +
          ", " +
          date +
          ", " +
          status +
          ", " +
          amount(income ? e.amountCents : -e.amountCents, hidden, true)
        }
        onClick={open}
      />
      <span className="inline-row">
        <CategoryStamp category={e.category} income={income} />
        <span className="desc">
          {e.description}
          <small>
            {date} · {e.category}
          </small>
        </span>
      </span>
      <span className="extra mut">{e.category}</span>
      <span className="extra mut">{date}</span>
      {toggle ? (
        <button
          className={"pill " + (paid ? "paid" : "due")}
          disabled={busy}
          aria-label={
            (paid ? "Marcar como pendente" : income ? "Marcar como recebido" : "Marcar como pago") +
            " · " +
            e.description
          }
          onClick={toggle}
        >
          {status}
        </button>
      ) : (
        <span className={"pill " + (paid ? "paid" : "due")}>{status}</span>
      )}
      <span className={"itemvalue " + (income ? "credit" : "")}>
        {amount(income ? e.amountCents : -e.amountCents, hidden, true)}
      </span>
      <span className="arrowdim">
        <ChevronRight className="gi gsmall" />
      </span>
    </div>
  );
}

type Props = {
  period: string;
  entries: FinanceEntry[];
  moves: SavedMove[];
  summary: Summary;
  hidden: boolean;
  bankBalance?: number | null;
  openPocket: () => void;
  openMove: () => void;
  openEntry: (e: FinanceEntry) => void;
  showList: (due: boolean) => void;
  showEvolution: () => void;
};
export function Dashboard({
  period,
  entries,
  moves,
  summary: g,
  hidden,
  bankBalance,
  openPocket,
  openMove,
  openEntry,
  showList,
  showEvolution,
}: Props) {
  const all = period === "ALL";
  const bills = entries
    .filter((e) => e.status === "pendente" && e.kind === "expense")
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  const done = entries.filter((e) => e.status === "pago").slice(0, 3);
  const latest = done.length ? done : entries.slice(0, 3);
  const money = (n: number) => amount(n, hidden);
  const metric = (icon: LucideIcon, tone: string, label: string, n: number) => (
    <div className="amountbox">
      <div className="inline-row">
        <Stamp icon={icon} tone={tone} />
        {label}
      </div>
      <strong className={n < 0 ? "negative" : ""}>{money(n)}</strong>
    </div>
  );
  return (
    <>
      <div className="summary">
        <section className="reserve">
          <Waves />
          <div className="rlabel inline-row">
            <ShieldCheck className="gi" />
            Reserva acumulada
          </div>
          <div className="rvalue">
            <small>R$</small> {hidden ? "••••" : formatBrl(g.reserve).slice(2).trim()}
          </div>
          <button className="rmove" onClick={openMove}>
            Movimentar <ArrowUpRight className="gi gsmall" />
          </button>
        </section>
        <section className="pnl totals" aria-label="Resumo financeiro">
          <div className="figures">
            {metric(ArrowDownLeft, "jade", "Recebido", g.income)}
            {metric(ArrowUpRight, "redink", "Pago líquido", g.paid)}
            {metric(Wallet, "blue-ui", "Disponível", g.net)}
          </div>
          <div className="projection">
            <div className="pendingamt inline-row">
              <Clock3 className="gi gsmall" />A pagar <b>{money(g.pending + g.overdue)}</b>
            </div>
            <div className="projected inline-row">
              Saldo previsto{" "}
              <b className={"forecast " + (g.forecast < 0 ? "negative" : "")}>{money(g.forecast)}</b>
            </div>
          </div>
          {!!(g.transfer || g.expected || g.refunds || g.overdue) && (
            <div className="totals-extra">
              {!!g.refunds && <span>Estornos abatidos {money(g.refunds)}</span>}
              {!!g.overdue && <span>Pendências anteriores {money(g.overdue)}</span>}
              {!!g.transfer && <span>Transferências da reserva {amount(g.transfer, hidden, true)}</span>}
              {!!g.expected && <span>A receber {money(g.expected)}</span>}
            </div>
          )}
        </section>
      </div>
      <section className="pnl wallets" aria-label="Saldo acumulado até o período">
        <div>
          Conta corrente<strong>{money(g.account)}</strong>
        </div>
        {typeof bankBalance === "number" && (
          <div>
            Saldo no Inter<strong>{money(bankBalance)}</strong>
          </div>
        )}
        <div>
          Meu Porquinho<strong>{money(g.pig)}</strong>
        </div>
        <div>
          Livre após contas<strong className={g.free < 0 ? "negative" : ""}>{money(g.free)}</strong>
        </div>
        <button onClick={openPocket}>
          Conferir saldos <ArrowUpRight size={15} />
        </button>
        {typeof bankBalance === "number" && (
          <small className="banknote">
            Saldo no Inter é o valor atual da conta corrente no banco, sem o Porquinho. Conta corrente é o
            saldo calculado pela planilha.
          </small>
        )}
        {g.pig < 0 && (
          <small>O Porquinho está negativo. Confira o saldo inicial e as aplicações do período.</small>
        )}
      </section>
      <div className="details">
        <div className="desktop-chart">
          {all ? (
            <section className="pnl graph">
              <div className="panelhead">
                <h2>Todos os períodos</h2>
              </div>
              <div className="all-summary">
                <div>
                  Entradas <b>{money(g.income + g.expected)}</b>
                </div>
                <div>
                  Saídas <b>{money(g.paid + g.pending)}</b>
                </div>
                <button className="textact" onClick={showEvolution}>
                  Ver evolução mensal <ArrowRight className="gi gsmall" />
                </button>
              </div>
            </section>
          ) : (
            <CashChart
              opening={g.opening}
              overdue={g.overdue}
              period={period}
              entries={entries}
              moves={moves}
              hidden={hidden}
            />
          )}
        </div>
        <section className="pnl payables">
          <div className="panelhead">
            <h2>Próximos pagamentos</h2>
            <button className="textact" onClick={() => showList(true)}>
              Ver todos <ArrowRight className="gi gsmall" />
            </button>
          </div>
          <div className="billrows">
            {bills.length ? (
              bills.slice(0, 3).map((e) => (
                <button key={e.id} className="bill" onClick={() => openEntry(e)}>
                  <span className="tear">
                    <b>{e.occurredOn.slice(-2)}</b>
                    <small>{shortMonth(e.occurredOn)}</small>
                  </span>
                  <span className="desc">
                    {e.description}
                    <small>
                      {/\(\d+\/\d+\)$/.test(e.description) ? (
                        <>
                          <Repeat className="gi gsmall" />
                          Mensal
                        </>
                      ) : (
                        e.category
                      )}
                      {all ? " · " + e.occurredOn.slice(0, 4) : ""}
                    </small>
                  </span>
                  <span className="billamt">{money(e.amountCents)}</span>
                  <span className="arrowdim">
                    <ChevronRight className="gi gsmall" />
                  </span>
                </button>
              ))
            ) : (
              <div className="nada">
                <Check className="gi" />
                Nenhum pagamento pendente
              </div>
            )}
          </div>
          {!!bills.length && (
            <div className="mobile-due">
              Total a pagar <strong>{money(g.pending + g.overdue)}</strong>
            </div>
          )}
        </section>
      </div>
      <section className="pnl list latest">
        <div className="panelhead">
          <h2>{done.length ? "Últimos lançamentos" : "Lançamentos"}</h2>
          <button className="textact" onClick={() => showList(false)}>
            Ver todos <ArrowRight className="gi gsmall" />
          </button>
        </div>
        <div className="listrows">
          {latest.length ? (
            latest.map((e) => (
              <EntryItem key={e.id} entry={e} all={all} hidden={hidden} open={() => openEntry(e)} />
            ))
          ) : (
            <div className="nada">Sem lançamentos neste período.</div>
          )}
        </div>
      </section>
    </>
  );
}
