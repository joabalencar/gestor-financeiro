import { createHash } from "node:crypto";
import { categoriesFor } from "./categories";

type TxKind = "income" | "expense";

const MAX_CENTS = 100_000_000_000;
const MAX_ROWS = 2_000;

export type ParsedMovement = {
  occurredOn: string;
  description: string;
  amountCents: number;
  kind: TxKind;
  category: string;
  fingerprint: string;
  externalId?: string;
};

export function parseStatement(text: string): { ok: true; rows: ParsedMovement[] } | { ok: false; error: string } {
  const source = text.replace(/^\uFEFF/, "").trim();
  if (source.length < 8) return { ok: false, error: "O arquivo está vazio." };
  const rows = /<OFX|<STMTTRN>/i.test(source) ? parseOfx(source) : parseCsv(source);
  if (rows.length === 0) {
    return { ok: false, error: "Não encontrei lançamentos. Use o OFX ou o CSV exportado pelo aplicativo do banco." };
  }
  if (rows.length > MAX_ROWS) return { ok: false, error: "O extrato passa de 2.000 lançamentos. Divida o arquivo por período." };
  return { ok: true, rows };
}

export function movementFromParts(input: {
  occurredOn: string;
  description: string;
  signedCents: number;
  fitId?: string;
  category?: string;
}): ParsedMovement | null {
  if (!isRealDate(input.occurredOn)) return null;
  const amountCents = Math.abs(input.signedCents);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > MAX_CENTS) return null;
  const kind: TxKind = input.signedCents < 0 ? "expense" : "income";
  const description = cleanDescription(input.description);
  if (!description) return null;
  const allowed = categoriesFor(kind);
  const category = input.category && allowed.includes(input.category) ? input.category : guessCategory(description, kind);
  const externalId = input.fitId?.trim().slice(0, 80) || undefined;
  return {
    occurredOn: input.occurredOn,
    description,
    amountCents,
    kind,
    category,
    externalId,
    fingerprint: fingerprintOf({
      occurredOn: input.occurredOn,
      kind,
      amountCents,
      description,
      fitId: externalId,
    }),
  };
}

export function guessCategory(description: string, kind: TxKind): string {
  const text = fold(description);
  const rules: { test: RegExp; income: string; expense: string }[] = [
    { test: /salario|folha de pagamento|proventos/, income: "Salário", expense: "Outros" },
    { test: /rendimento|dividend|tesouro|aplicacao|\bcdb\b/, income: "Investimentos", expense: "Investimentos" },
    { test: /plantao|freelance|honorario/, income: "Renda Extra/Plantão", expense: "Outros" },
    { test: /aluguel|condominio|\biptu\b|imobili/, income: "Outros", expense: "Moradia" },
    { test: /mercado|supermerc|padaria|ifood|restaurante|lanchonete|acougue|hortifruti|carrefour|assai/, income: "Outros", expense: "Alimentação" },
    { test: /uber|99app|posto |combust|estaciona|pedagio|shell|ipiranga/, income: "Outros", expense: "Transporte" },
    { test: /enel|cemig|copel|sabesp|sanepar|comgas|\bvivo\b|\bclaro\b|\btim\b|internet|energia eletr/, income: "Outros", expense: "Contas Fixas" },
    { test: /farmacia|drogaria|hospital|unimed|amil|hapvida|laboratorio/, income: "Outros", expense: "Saúde" },
    { test: /netflix|spotify|cinema|steam|ingresso/, income: "Outros", expense: "Lazer" },
  ];
  for (const rule of rules) {
    if (rule.test.test(text)) return kind === "income" ? rule.income : rule.expense;
  }
  return "Outros";
}

function parseOfx(text: string): ParsedMovement[] {
  const rows: ParsedMovement[] = [];
  for (const block of text.split(/<STMTTRN>/i).slice(1)) {
    const body = block.split(/<\/STMTTRN>/i)[0] ?? block;
    const signed = parseSignedCents(tag(body, "TRNAMT"));
    const occurredOn = parseDate(tag(body, "DTPOSTED"));
    if (signed == null || !occurredOn) continue;
    const description = tag(body, "MEMO") || tag(body, "NAME") || "Lançamento bancário";
    const row = movementFromParts({
      occurredOn,
      description,
      signedCents: signed,
      fitId: tag(body, "FITID"),
    });
    if (row) rows.push(row);
  }
  return rows;
}

function parseCsv(text: string): ParsedMovement[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const sep = lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
  const table = lines.map((line) => splitCsvLine(line, sep));
  const header = table[0].map(fold);
  const hasHeader = header.some((cell) => /data|date|descr|histor|valor|amount|debito|credito/.test(cell));
  const dateIdx = hasHeader ? header.findIndex((cell) => /^(data|date)$/.test(cell) || cell.startsWith("data")) : 0;
  const descIdx = hasHeader
    ? header.findIndex((cell) => /descr|histor|titulo|memo|estabelecimento|lancamento/.test(cell))
    : 1;
  const debitIdx = hasHeader ? header.findIndex((cell) => /debito|saida/.test(cell)) : -1;
  const creditIdx = hasHeader ? header.findIndex((cell) => /^credito$|entrada/.test(cell)) : -1;
  const amountIdx = hasHeader
    ? header.findIndex((cell) => /valor|amount/.test(cell) && !cell.includes("saldo"))
    : -1;
  const body = hasHeader ? table.slice(1) : table;
  const rows: ParsedMovement[] = [];
  for (const cells of body) {
    const occurredOn = parseDate(cells[dateIdx] ?? "");
    if (!occurredOn) continue;
    const description = cells[descIdx] ?? cells.find((cell) => /[a-zA-ZÀ-ÿ]{3,}/.test(cell)) ?? "";
    if (/^saldo\b/i.test(fold(description))) continue;
    const signed = signedFromCells(cells, { debitIdx, creditIdx, amountIdx });
    if (signed == null) continue;
    const row = movementFromParts({ occurredOn, description, signedCents: signed });
    if (row) rows.push(row);
  }
  return rows;
}

function signedFromCells(cells: string[], index: { debitIdx: number; creditIdx: number; amountIdx: number }): number | null {
  if (index.debitIdx >= 0 || index.creditIdx >= 0) {
    const debit = index.debitIdx >= 0 ? parseSignedCents(cells[index.debitIdx] ?? "") : null;
    const credit = index.creditIdx >= 0 ? parseSignedCents(cells[index.creditIdx] ?? "") : null;
    if (credit != null && Math.abs(credit) > 0 && (debit == null || Math.abs(debit) === 0)) return Math.abs(credit);
    if (debit != null && Math.abs(debit) > 0) return -Math.abs(debit);
  }
  if (index.amountIdx >= 0) return parseSignedCents(cells[index.amountIdx] ?? "");
  for (let cursor = cells.length - 1; cursor >= 0; cursor -= 1) {
    const signed = parseSignedCents(cells[cursor] ?? "");
    if (signed != null) return signed;
  }
  return null;
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}>\\s*([^<\\r\\n]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

function splitCsvLine(line: string, sep: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else quoted = false;
      } else current += char;
    } else if (char === '"') quoted = true;
    else if (char === sep) {
      cells.push(current.trim());
      current = "";
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

export function parseSignedCents(raw: string): number | null {
  let text = raw.trim().replace(/\s/g, "").replace(/R\$/gi, "");
  if (!text || text === "-") return null;
  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.startsWith("-")) {
    negative = true;
    text = text.slice(1);
  } else if (text.startsWith("+")) text = text.slice(1);
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  let normalized = text;
  if (lastComma >= 0 && lastDot >= 0) {
    normalized = lastComma > lastDot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const fraction = text.length - lastComma - 1;
    normalized = fraction === 2 ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, "");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return negative ? -cents : cents;
}

export function parseDate(raw: string): string | null {
  const text = raw.trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const brazilian = text.match(/^(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  const shortYear = text.match(/^(\d{2})[/\-.](\d{2})[/\-.](\d{2})$/);
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})/);
  let year = 0;
  let month = 0;
  let day = 0;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (brazilian) {
    day = Number(brazilian[1]);
    month = Number(brazilian[2]);
    year = Number(brazilian[3]);
  } else if (shortYear) {
    day = Number(shortYear[1]);
    month = Number(shortYear[2]);
    year = 2000 + Number(shortYear[3]);
  } else if (compact && !text.includes("/") && !text.includes("-")) {
    year = Number(compact[1]);
    month = Number(compact[2]);
    day = Number(compact[3]);
  } else return null;
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isRealDate(isoDate) ? isoDate : null;
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function cleanDescription(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 1) return "";
  return text.slice(0, 80);
}

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function fingerprintOf(row: { occurredOn: string; kind: string; amountCents: number; description: string; fitId?: string }): string {
  const fit = row.fitId?.trim();
  const basis = fit
    ? `fit:${fit}|${row.occurredOn}|${row.amountCents}`
    : `row:${row.occurredOn}|${row.kind}|${row.amountCents}|${fold(row.description)}`;
  return createHash("sha256").update(basis).digest("hex");
}
