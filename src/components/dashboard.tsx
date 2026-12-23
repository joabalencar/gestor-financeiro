"use client";

import {
  ChevronRight,
  ShoppingCart,
  Car,
  Heart,
  Bolt,
  House,
  BriefcaseBusiness,
  ShoppingBag,
  PiggyBank,
  Wallet,
  Ticket,
  ChartNoAxesCombined,
  type LucideIcon,
} from "lucide-react";
import { formatBrl } from "@/lib/money";
import type { FinanceEntry } from "@/lib/finance";
import { neutral, label, REFUND } from "@/lib/pocket";

export function Logo() {
  return (
    <div className="brand">
      <span className="logo" aria-hidden />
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
const cats: Record<string, [LucideIcon, string]> = {
  Moradia: [House, "blue-ui"],
  Alimentação: [ShoppingCart, "amber"],
  Transporte: [Car, "jade"],
  Lazer: [Ticket, "purpleink"],
  Investimentos: [ChartNoAxesCombined, "blue-ui"],
  "Meu Porquinho": [PiggyBank, "purpleink"],
  "Saldo inicial da conta": [Wallet, "blue-ui"],
  Saúde: [Heart, "redink"],
  "Contas Fixas": [Bolt, "amber"],
};
function Stamp({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span
      className="stamp"
      style={{
        color: "var(--" + tone + ")",
        background: "color-mix(in srgb, var(--" + tone + ") 11%, var(--paper))",
      }}
    >
      <Icon className="gi" />
    </span>
  );
}
export function CategoryStamp({ category, income = false }: { category: string; income?: boolean }) {
  const [icon, tone] =
    !neutral(category) && income
      ? ([BriefcaseBusiness, "jade"] as const)
      : (cats[category] ?? [ShoppingBag, "sub"]);
  return <Stamp icon={icon} tone={tone} />;
}
export function origin(e: FinanceEntry) {
  if (e.sample) return "Exemplo";
  const source = e.source || (e.fingerprint ? "Importado" : "Manual");
  return [source, e.recordedBy].filter(Boolean).join(" · ");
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
          <span className="entry-source">{origin(e)}</span>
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
      <span className={"itemvalue " + (income ? "credit" : "negative")}>
        {amount(income ? e.amountCents : -e.amountCents, hidden, true)}
      </span>
      <span className="arrowdim">
        <ChevronRight className="gi gsmall" />
      </span>
    </div>
  );
}
