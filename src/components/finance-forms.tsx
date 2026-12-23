"use client";

import { useState, type ReactNode } from "react";
import { Pencil, Trash2, Check, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogHeader, DialogDescription } from "./ui/dialog";
import { amount, dateBr, origin } from "./dashboard";
import {
  PIG,
  label as movementLabel,
  neutral,
  REFUND,
  START,
  YIELD,
  ACCOUNT,
  ADJUST,
  pocketDelta,
  special,
  incomeOf,
  expenseOf,
} from "@/lib/pocket";
import { categoriesFor } from "@/lib/categories";
import type { BookView } from "@/lib/ledger";
import { centsToInput, formatBrl, parseBrlToCents } from "@/lib/money";
import { addMonthsIso, maskBrlInput, type FinanceEntry, type TxKind, type TxStatus } from "@/lib/finance";
import { todayIso } from "@/lib/months";
import {
  moveNames,
  moveLabels,
  reserveDelta,
  cashDelta,
  summarize,
  type Move,
  type SavedMove,
} from "@/lib/reserve";

export function Modal({
  title,
  description,
  children,
  close,
  busy = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
    >
      <DialogContent showCloseButton={!busy} className="gf-dialog sm:max-w-[430px]">
        <DialogHeader>
          <DialogTitle className="pr-8 text-lg font-semibold leading-tight">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export type Mutation = (
  path: string,
  method: string,
  body: unknown,
  message: string,
  newPeriod?: string,
) => Promise<boolean>;
type Shared = {
  book: BookView;
  period: string;
  close: () => void;
  busy: boolean;
  mutate: Mutation;
  hidden: boolean;
};

export function EntryForm({
  book,
  period,
  close,
  busy,
  mutate,
  entry,
  hidden,
}: Shared & { entry: FinanceEntry | null }) {
  const today = todayIso();
  const [date, setDate] = useState(
    entry?.occurredOn ?? (period === "ALL" || period === today.slice(0, 7) ? today : period + "-01"),
  );
  const [kind, setKind] = useState<TxKind>(entry?.kind ?? "expense");
  const [name, setName] = useState(entry?.description ?? "");
  const [category, setCategory] = useState(entry?.category ?? categoriesFor(kind)[0]);
  const [status, setStatus] = useState<TxStatus>(entry?.status ?? (date > today ? "pendente" : "pago"));
  const [value, setValue] = useState(entry ? centsToInput(entry.amountCents) : "");
  const [repeat, setRepeat] = useState(1);
  const [error, setError] = useState("");
  const ym = date.slice(0, 7);
  const g = summarize(
    book.entries.filter((row) => row.id !== entry?.id),
    book.reserveMoves,
    ym,
  );
  const cents = parseBrlToCents(value) ?? 0;
  const delta = category === PIG ? 0 : kind === "income" ? cents : -cents;
  return (
    <Modal busy={busy} title={entry ? "Editar lançamento" : "Novo lançamento"} close={close}>
      <form
        className="gf-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (!cents || !name.trim()) return setError("Informe a descrição e um valor maior que zero.");
          void mutate(
            entry ? "/api/entries/" + entry.id : "/api/entries",
            entry ? "PATCH" : "POST",
            {
              kind,
              description: name.trim(),
              amountCents: cents,
              category,
              occurredOn: date,
              status,
              repeatCount: repeat,
            },
            entry
              ? "Lançamento atualizado."
              : repeat > 1
                ? repeat + " lançamentos criados."
                : "Lançamento adicionado.",
            period === "ALL" ? "ALL" : ym,
          );
        }}
      >
        <div className="gf-switch">
          {(["expense", "income"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === kind}
              onClick={() => {
                if (k !== kind) {
                  setKind(k);
                  setCategory(categoriesFor(k)[0]);
                }
              }}
            >
              {k === "expense" ? (
                <>
                  <ArrowUpRight size={16} />
                  Despesa
                </>
              ) : (
                <>
                  <ArrowDownLeft size={16} />
                  Receita
                </>
              )}
            </button>
          ))}
        </div>
        <label>
          Descrição
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Ex. Academia"
            required
          />
        </label>
        <div className="gf-pair">
          <label>
            Valor (R$)
            <input
              inputMode="decimal"
              required
              placeholder="0,00"
              value={value}
              onChange={(e) => setValue(maskBrlInput(e.target.value))}
            />
          </label>
          <label>
            Data
            <input
              type="date"
              min="2000-01-01"
              max="2100-12-31"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (!entry && e.target.value > today) setStatus("pendente");
              }}
              required
            />
          </label>
        </div>
        <div className="gf-pair">
          <label>
            Categoria
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {[...new Set([category, ...categoriesFor(kind)])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as TxStatus)}>
              <option value="pago">{kind === "expense" ? "Pago" : "Recebido"}</option>
              <option value="pendente">Pendente</option>
            </select>
          </label>
        </div>
        {!entry && (
          <label>
            Recorrência
            <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
              <option value={1}>Lançamento único</option>
              {Array.from({ length: 11 }, (_, i) => (
                <option value={i + 2} key={i}>
                  Mensal por {i + 2} meses
                </option>
              ))}
            </select>
          </label>
        )}
        {repeat > 1 && date && (
          <p className="gf-note">
            {repeat} lançamentos de {formatBrl(cents)} até {dateBr(addMonthsIso(date, repeat - 1))}. Os
            próximos ficam pendentes.
          </p>
        )}
        <div className="gf-impact" aria-live="polite">
          <p>
            Saldo previsto do mês <strong>{amount(g.forecast + delta, hidden)}</strong>
          </p>
          <p>
            Reserva sem alteração <strong>{amount(g.reserve, hidden)}</strong>
          </p>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="gf-submit" disabled={busy}>
          {busy ? "Salvando…" : entry ? "Salvar alterações" : "Adicionar lançamento"}
        </button>
      </form>
    </Modal>
  );
}

export function EntryDetail({
  entry: e,
  close,
  busy,
  mutate,
  edit,
  hidden,
}: Shared & { entry: FinanceEntry; edit: () => void }) {
  const [removing, setRemoving] = useState(false);
  const done = e.status === "pago",
    income = e.kind === "income";
  const status = done ? "pendente" : "pago";
  const label = done ? "Marcar como pendente" : income ? "Marcar como recebido" : "Marcar como pago";
  return (
    <Modal
      busy={busy}
      close={close}
      title={removing ? "Excluir lançamento?" : e.description}
      description={
        (removing ? e.description + " · " : "") +
        dateBr(e.occurredOn) +
        " · " +
        e.category +
        " · " +
        origin(e)
      }
    >
      <div className="gf-fields">
        <div className="gf-impact">
          <p>
            {done && (neutral(e.category) || e.category === REFUND)
              ? movementLabel(e)
              : done
                ? income
                  ? "Recebido"
                  : "Pago"
                : "Pendente"}
            <strong>{amount(income ? e.amountCents : -e.amountCents, hidden, true)}</strong>
          </p>
        </div>
        {removing ? (
          <>
            <button
              disabled={busy}
              className="gf-submit danger"
              onClick={() => void mutate("/api/entries/" + e.id, "DELETE", null, "Lançamento excluído.")}
            >
              Confirmar exclusão
            </button>
            <button className="gf-outline" onClick={() => setRemoving(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button
              className="gf-submit"
              disabled={busy}
              onClick={() => void mutate("/api/entries/" + e.id, "PATCH", { status }, "Status atualizado.")}
            >
              <Check size={17} />
              {label}
            </button>
            <div className="gf-pair">
              <button className="gf-outline" disabled={busy} onClick={edit}>
                <Pencil size={15} />
                Editar
              </button>
              <button disabled={busy} className="gf-outline danger" onClick={() => setRemoving(true)}>
                <Trash2 size={15} />
                Excluir
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export function ReserveForm({ book, period, close, busy, mutate, hidden }: Shared) {
  const today = todayIso(),
    current = today.slice(0, 7);
  const start = period === "ALL" || period >= current ? today : period + "-01";
  const moves = book.reserveMoves;
  const [kind, setKind] = useState<Move["kind"]>(moves.length ? "withdraw" : "opening");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(start);
  const [error, setError] = useState("");
  const [remove, setRemove] = useState<SavedMove | null>(null);
  const ym = date.slice(0, 7);
  const g = summarize(book.entries, moves, ym);
  const n = parseBrlToCents(value) ?? 0;
  const move = { kind, amountCents: n, occurredOn: date };
  const balances = new Map<string, number>();
  for (const e of book.entries) {
    const month = e.occurredOn.slice(0, 7);
    if (e.status !== "pago" || e.sample || month >= ym) continue;
    balances.set(month, (balances.get(month) ?? 0) + (incomeOf(e) - expenseOf(e)));
  }
  const suggestion = [...balances.values()].reduce((sum, n) => sum + Math.max(0, n), 0);
  const actions: Move["kind"][] = moves.length ? ["withdraw", "deposit"] : ["opening", "deposit"];
  const help = {
    opening: "Informe o que já estava guardado. Esse valor não entra como receita do mês.",
    deposit: "O dinheiro sai do saldo disponível e vai para a reserva.",
    withdraw: "O dinheiro sai da reserva e volta para o saldo do mês.",
  };
  if (remove)
    return (
      <Modal
        title="Desfazer movimentação?"
        busy={busy}
        close={() => setRemove(null)}
        description={
          moveLabels[remove.kind] +
          " · " +
          dateBr(remove.occurredOn) +
          " · " +
          amount(remove.amountCents, hidden)
        }
      >
        <button
          disabled={busy}
          className="gf-submit danger"
          onClick={() => void mutate("/api/reserve", "DELETE", { id: remove.id }, "Movimentação desfeita.")}
        >
          Desfazer movimentação
        </button>
        <button className="gf-outline" onClick={() => setRemove(null)}>
          Cancelar
        </button>
      </Modal>
    );
  return (
    <Modal title="Movimentar reserva" busy={busy} close={close}>
      <form
        className="gf-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (!n) return setError("Informe um valor maior que zero.");
          if (kind === "withdraw" && n > g.reserve) return setError("O valor ultrapassa a reserva.");
          if (kind === "deposit" && n > g.account)
            return setError("O valor supera o saldo acumulado em conta.");
          void mutate("/api/reserve", "POST", move, "Reserva atualizada.", period === "ALL" ? "ALL" : ym);
        }}
      >
        <div className="gf-switch">
          {actions.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setError("");
              }}
            >
              {moveNames[k]}
            </button>
          ))}
        </div>
        <p className="gf-note">{help[kind]}</p>
        {kind === "opening" && !hidden && suggestion > 0 && suggestion <= 100_000_000_000 && (
          <button type="button" className="gf-outline" onClick={() => setValue(centsToInput(suggestion))}>
            Preencher com {formatBrl(suggestion)} dos meses anteriores positivos e já pagos
          </button>
        )}
        <div className="gf-pair">
          <label>
            Valor (R$)
            <input
              inputMode="decimal"
              placeholder="0,00"
              value={value}
              onChange={(e) => {
                setValue(maskBrlInput(e.target.value));
                setError("");
              }}
              required
            />
          </label>
          <label>
            Data
            <input
              type="date"
              min="2000-01-01"
              max={today}
              required
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError("");
              }}
            />
          </label>
        </div>
        <div className="gf-impact" aria-live="polite">
          <p>
            Reserva no mês <strong>{amount(g.reserve, hidden)}</strong>
          </p>
          <p>
            Reserva após a operação <strong>{amount(g.reserve + reserveDelta(move), hidden)}</strong>
          </p>
          <p>
            Conta após a operação <strong>{amount(g.account + cashDelta(move), hidden)}</strong>
          </p>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="gf-submit" disabled={busy}>
          {busy ? "Salvando…" : kind === "opening" ? "Confirmar saldo inicial" : "Confirmar transferência"}
        </button>
      </form>
      {!!moves.length && (
        <details className="gf-history">
          <summary>Histórico da reserva ({moves.length})</summary>
          {[...moves].reverse().map((m) => (
            <div key={m.id}>
              <span>
                {moveLabels[m.kind]}
                <small>{dateBr(m.occurredOn)}</small>
              </span>
              <b>{amount(reserveDelta(m), hidden, true)}</b>
              <button
                disabled={busy}
                aria-label={"Desfazer " + moveLabels[m.kind] + " de " + dateBr(m.occurredOn)}
                onClick={() => setRemove(m)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </details>
      )}
    </Modal>
  );
}

export function PocketForm({ book, close, busy, hidden, mutate }: Shared) {
  const today = todayIso();
  const [corrections, setCorrections] = useState<string[]>([]);
  const old = book.entries.filter(
    (e) =>
      e.fingerprint && ["Investimentos", "Outros"].includes(e.category) && special(e.description, e.kind),
  );
  const [mode, setMode] = useState("check");
  const [date, setDate] = useState(today);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const current = book.entries.filter((e) => e.status === "pago" && e.occurredOn <= date);
  const pig = current.reduce((n, e) => n + pocketDelta(e), 0);
  const n = parseBrlToCents(value) ?? 0;
  const diff = mode === "check" ? n - pig : mode === "withdraw" ? -n : n;
  const category = mode === "check" ? reason : mode === "start" ? START : mode === "bank" ? ACCOUNT : PIG;
  const kind = category === PIG ? (diff > 0 ? "expense" : "income") : diff > 0 ? "income" : "expense";
  const description =
    category === PIG ? (diff > 0 ? "Aplicação no Porquinho" : "Resgate do Porquinho") : category;
  const exists =
    (category === START || category === ACCOUNT) && book.entries.some((e) => e.category === category);
  const ok =
    date &&
    diff &&
    category &&
    !exists &&
    (n || (mode === "check" && /^0([,.]00)?$/.test(value))) &&
    (mode !== "withdraw" || n <= pig);
  return (
    <Modal
      title="Conta e Meu Porquinho"
      close={close}
      busy={busy}
      description="Use o saldo líquido disponível no Inter. Confira as movimentações antes de registrar diferenças."
    >
      {old.length > 0 && (
        <details className="gf-history">
          <summary>Revisar importações antigas ({old.length})</summary>
          <div className="max-h-48 overflow-y-auto">
            {old.map((e) => (
              <label className="flex gap-2 py-2 text-xs" key={e.id}>
                <input
                  type="checkbox"
                  checked={corrections.includes(e.id)}
                  onChange={(ev) =>
                    setCorrections(
                      ev.target.checked ? [...corrections, e.id] : corrections.filter((id) => id !== e.id),
                    )
                  }
                />
                <span>
                  {dateBr(e.occurredOn)} · {amount(e.amountCents, hidden)} · {e.description}
                  <br /> {e.category} → {special(e.description, e.kind)}
                </span>
              </label>
            ))}
          </div>
          <button
            className="gf-outline"
            disabled={!corrections.length || busy || corrections.length > 100}
            onClick={() =>
              void mutate("/api/bank/correct", "POST", corrections, "Classificações atualizadas.")
            }
          >
            Corrigir categorias ({corrections.length}/100)
          </button>
        </details>
      )}
      <form
        className="gf-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok)
            void mutate(
              "/api/entries",
              "POST",
              {
                kind,
                description,
                category,
                status: "pago",
                occurredOn: date,
                amountCents: Math.abs(diff),
                expectedPig: pig,
              },
              "Saldo atualizado.",
              date.slice(0, 7),
            );
        }}
      >
        <label>
          Operação
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setValue("");
              setReason("");
            }}
          >
            <option value="check">Conferir saldo do Porquinho</option>
            <option value="start">{START}</option>
            <option value="bank">{ACCOUNT}</option>
            <option value="deposit">Aplicar no Porquinho</option>
            <option value="withdraw">Resgatar do Porquinho</option>
          </select>
        </label>
        {(mode === "start" || mode === "bank") && (
          <p className="gf-note">
            Informe apenas o valor anterior à primeira movimentação importada. Escolha a data de início do
            histórico.
          </p>
        )}
        <label>
          Data
          <input
            type="date"
            min="2000-01-01"
            max={today}
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setReason("");
            }}
          />
        </label>
        <label>
          {mode === "check" ? "Saldo líquido no Inter (R$)" : "Valor (R$)"}
          <input
            inputMode="decimal"
            required
            placeholder="0,00"
            value={value}
            onChange={(e) => {
              setValue(maskBrlInput(e.target.value));
              setReason("");
            }}
          />
        </label>
        {mode !== "bank" && (
          <div className="gf-impact">
            <p>
              Porquinho calculado <strong>{amount(pig, hidden)}</strong>
            </p>
            {value && (
              <p>
                {mode === "check" ? "Diferença" : "Após a operação"}
                <strong>{amount(mode === "check" ? diff : pig + diff, hidden)}</strong>
              </p>
            )}
          </div>
        )}
        {mode === "check" &&
          value &&
          (diff === 0 ? (
            <p>Saldos conferidos.</p>
          ) : (
            <>
              <p className="gf-note">
                Verifique saldo inicial, aplicações e resgates ausentes. Uma correção não entra como receita
                ou despesa.
              </p>
              <label>
                Como registrar a diferença?
                <select value={reason} onChange={(e) => setReason(e.target.value)} required>
                  <option value="">Escolha após conferir</option>
                  {diff > 0 && <option value={YIELD}>Rendimento líquido confirmado</option>}
                  <option value={ADJUST}>Correção de saldo</option>
                </select>
              </label>
            </>
          ))}
        {exists && <p role="alert">Saldo inicial já registrado. Edite em Lançamentos.</p>}
        {mode === "withdraw" && n > pig && (
          <p role="alert">Resgate maior que o saldo calculado. Confira o saldo inicial.</p>
        )}
        <button disabled={busy || !ok} className="gf-submit">
          {busy ? "Salvando…" : "Confirmar operação"}
        </button>
      </form>
    </Modal>
  );
}
