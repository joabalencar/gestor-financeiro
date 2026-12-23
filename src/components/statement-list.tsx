"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, X, Search } from "lucide-react";
import { categoriesFor } from "@/lib/categories";
import type { FinanceEntry } from "@/lib/finance";
import { amount, EntryItem } from "./dashboard";

import { neutral, REFUND, incomeOf, expenseOf } from "@/lib/pocket";
export const emptyFilters = { person: "", search: "", kind: "", category: "", status: "", sort: "date-desc" };
export type Filters = typeof emptyFilters;
export function filterEntries(entries: FinanceEntry[], f: Filters) {
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim();
  return entries
    .filter(
      (e) =>
        (!f.person || (f.person === "?" ? !e.recordedBy : f.person === ":" + e.recordedBy)) &&
        (!f.kind ||
          f.kind === (neutral(e.category) ? "internal" : e.category === REFUND ? "refund" : e.kind)) &&
        (!f.status || f.status === e.status) &&
        (!f.category || f.category === e.category) &&
        (!f.search || fold(e.description).includes(fold(f.search))),
    )
    .sort(
      (a, b) =>
        (f.sort.startsWith("date")
          ? a.occurredOn.localeCompare(b.occurredOn)
          : a.amountCents - b.amountCents) * (f.sort.endsWith("desc") ? -1 : 1),
    );
}
export function StatementList({
  period,
  members = [],
  entries,
  filtered,
  filters,
  setFilters,
  open,
  hidden,
  toggle,
  busy,
}: {
  period: string;
  members?: string[];
  entries: FinanceEntry[];
  filtered: FinanceEntry[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  open: (e: FinanceEntry) => void;
  hidden: boolean;
  toggle: (e: FinanceEntry) => void;
  busy: boolean;
}) {
  const [page, setPage] = useState(0);
  const update = (patch: Partial<Filters>) => {
    setPage(0);
    setFilters({ ...filters, ...patch });
  };
  const size = 30,
    pages = Math.max(1, Math.ceil(filtered.length / size)),
    idx = Math.min(pages - 1, page);
  const cats = [
    ...new Set([...categoriesFor("income"), ...categoriesFor("expense"), ...entries.map((e) => e.category)]),
  ];
  const authors = [
    ...new Set([...members, ...entries.map((e) => e.recordedBy).filter((v): v is string => !!v)]),
  ];
  const slice = filtered.slice(idx * size, (idx + 1) * size);
  const income = filtered.reduce((t, e) => t + incomeOf(e), 0);
  const expense = filtered.reduce((t, e) => t + expenseOf(e), 0);
  return (
    <section className="pnl list">
      <div className="filters">
        {(
          [
            ["Todos", "", ""],
            ["Realizados", "pago", ""],
            ["A pagar", "pendente", "expense"],
            ["A receber", "pendente", "income"],
          ] as const
        ).map(([label, status, kind]) => (
          <button
            key={label}
            aria-pressed={filters.status === status && filters.kind === kind}
            onClick={() => update({ status, kind })}
          >
            {label}
          </button>
        ))}
      </div>
      {authors.length > 0 && (
        <div className="family-filter" role="group" aria-label="Filtrar por pessoa">
          {[
            ["", "Família"],
            ...authors.map((a) => [":" + a, a]),
            ...(entries.some((e) => !e.recordedBy) ? [["?", "Sem identificação"]] : []),
          ].map(([value, name]) => (
            <button
              key={value}
              aria-pressed={filters.person === value}
              onClick={() => update({ person: value })}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="gf-filters">
        <label>
          <Search size={16} />
          <input
            placeholder="Buscar por descrição"
            aria-label="Buscar por descrição"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <select aria-label="Tipo" value={filters.kind} onChange={(e) => update({ kind: e.target.value })}>
          <option value="">Todos os tipos</option>
          <option value="internal">Transferências e ajustes</option>
          <option value="refund">Estornos</option>
          <option value="income">Receitas</option>
          <option value="expense">Despesas</option>
        </select>
        <select
          aria-label="Categoria"
          value={filters.category}
          onChange={(e) => update({ category: e.target.value })}
        >
          <option value="">Categorias</option>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">Todos os status</option>
          <option value="pago">Pagos e recebidos</option>
          <option value="pendente">Pendentes</option>
        </select>
        <select
          aria-label="Ordenar por"
          value={filters.sort}
          onChange={(e) => update({ sort: e.target.value })}
        >
          <option value="date-desc">Mais recentes</option>
          <option value="date-asc">Mais antigos</option>
          <option value="amount-desc">Maior valor</option>
          <option value="amount-asc">Menor valor</option>
        </select>
        <button className="eye" aria-label="Limpar filtros" onClick={() => update(emptyFilters)}>
          <X size={17} />
        </button>
      </div>
      <div className="gf-result">
        <span>
          {filtered.length} {filtered.length === 1 ? "registro" : "registros"}
        </span>
        <span>
          Entradas <b>{amount(income, hidden)}</b>
        </span>
        <span>
          Saídas <b>{amount(expense, hidden)}</b>
        </span>
        <span>
          Saldo <b>{amount(income - expense, hidden)}</b>
        </span>
      </div>
      <div className="listrows">
        {filtered.length ? (
          slice.map((e, index) => (
            <div key={e.id} className="dated-entry">
              {filters.sort.startsWith("date") && slice[index - 1]?.occurredOn !== e.occurredOn && (
                <h3>{e.occurredOn.split("-").reverse().join("/")}</h3>
              )}
              <EntryItem
                key={e.id}
                entry={e}
                all={period === "ALL"}
                hidden={hidden}
                open={() => open(e)}
                toggle={() => toggle(e)}
                busy={busy}
              />
            </div>
          ))
        ) : (
          <p className="nada">Nenhum lançamento encontrado.</p>
        )}
      </div>
      {pages > 1 && (
        <div className="pagination">
          <button disabled={idx === 0} onClick={() => setPage(idx - 1)} aria-label="Página anterior">
            <ChevronLeft size={17} />
          </button>
          {idx + 1} de {pages}
          <button disabled={idx === pages - 1} onClick={() => setPage(idx + 1)} aria-label="Próxima página">
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </section>
  );
}
