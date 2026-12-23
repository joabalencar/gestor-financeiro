import { label } from "./pocket";
import type { BookView } from "./ledger";
import type { FinanceEntry } from "./finance";
import { todayIso } from "./months";

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function textCell(v: string) {
  const safe = /^[\s]*[=+\-@]/.test(v) ? "'" + v : v;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function exportCsv(rows: FinanceEntry[], period: string) {
  const content = rows.map((e) =>
    [
      e.occurredOn.split("-").reverse().join("/"),
      textCell(e.description),
      textCell(e.category),
      label(e),
      e.status === "pago" ? "Pago/Recebido" : "Pendente",
      ((e.kind === "expense" ? -e.amountCents : e.amountCents) / 100).toFixed(2).replace(".", ","),
    ].join(";"),
  );
  download(
    "\uFEFF" + ["Data;Descrição;Categoria;Tipo;Status;Valor (R$)", ...content].join("\r\n"),
    "planilha_financeira_" + (period === "ALL" ? "geral" : period) + ".csv",
    "text/csv;charset=utf-8",
  );
}

export function exportBackup(book: BookView) {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    transactions: book.entries.map((e) => ({
      type: e.kind === "income" ? "receita" : "despesa",
      date: e.occurredOn,
      description: e.description,
      category: e.category,
      status: e.status,
      amount: e.amountCents / 100,
      amountCents: e.amountCents,
      fingerprint: e.fingerprint,
      recordedBy: e.recordedBy,
      source: e.source,
      sample: e.sample || undefined,
    })),
    budgets: Object.fromEntries(book.budgets.map((b) => [b.category, b.limitCents / 100])),
    accumulateSettings: book.settings,
    reserveMoves: book.reserveMoves.map(({ kind, amountCents, occurredOn }) => ({
      kind,
      amountCents,
      occurredOn,
    })),
  };
  download(JSON.stringify(payload), "backup_gestor_financeiro_" + todayIso() + ".json", "application/json");
}
