import { special } from "./pocket";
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
  matchId?: string;
};

export function parseStatement(
  text: string,
): { ok: true; rows: ParsedMovement[] } | { ok: false; error: string } {
  const source = text.replace(/^\uFEFF/, "").trim();
  if (source.length < 8) return { ok: false, error: "O arquivo está vazio." };
  const rows = /<OFX|<STMTTRN>/i.test(source) ? parseOfx(source) : parseCsv(source);
  if (rows.length === 0) {
    return {
      ok: false,
      error: "Não encontrei lançamentos. Use o OFX ou o CSV exportado pelo aplicativo do banco.",
    };
  }
  if (rows.length > MAX_ROWS)
    return { ok: false, error: "O extrato passa de 2.000 lançamentos. Divida o arquivo por período." };
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.externalId) continue;
    const seq = counts.get(row.fingerprint) ?? 0;
    counts.set(row.fingerprint, seq + 1);
    if (seq) {
      row.externalId = "repeat-" + row.fingerprint.slice(0, 50) + "-" + seq;
      row.fingerprint = fingerprintOf({ ...row, fitId: row.externalId });
    }
  }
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
  const category =
    input.category && allowed.includes(input.category) ? input.category : guessCategory(description, kind);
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
  const detected = special(description, kind);
  if (detected) return detected;
  const text = fold(description);
  const rules: { test: RegExp; income: string; expense: string }[] = [
    { test: /salario|folha de pagamento|proventos/, income: "Salário", expense: "Outros" },
    {
      test: /rendimento|dividend|tesouro|aplicacao|\bcdb\b/,
      income: "Investimentos",
      expense: "Investimentos",
    },
    { test: /plantao|freelance|honorario/, income: "Renda Extra/Plantão", expense: "Outros" },
    { test: /aluguel|condominio|\biptu\b|imobili/, income: "Outros", expense: "Moradia" },
    {
      test: /mercado|supermerc|padaria|ifood|restaurante|lanchonete|acougue|hortifruti|carrefour|assai/,
      income: "Outros",
      expense: "Alimentação",
    },
    {
      test: /uber|99app|posto |combust|estaciona|pedagio|shell|ipiranga/,
      income: "Outros",
      expense: "Transporte",
    },
    {
      test: /enel|cemig|copel|sabesp|sanepar|comgas|\bvivo\b|\bclaro\b|\btim\b|internet|energia eletr/,
      income: "Outros",
      expense: "Contas Fixas",
    },
    {
      test: /farmacia|drogaria|hospital|unimed|amil|hapvida|laboratorio/,
      income: "Outros",
      expense: "Saúde",
    },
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
    const amount = parseSignedCents(tag(body, "TRNAMT"));
    const occurredOn = parseDate(tag(body, "DTPOSTED"));
    if (amount == null || !occurredOn) continue;
    const signed = applyTransactionType(amount, tag(body, "TRNTYPE"));
    const row = movementFromParts({
      occurredOn,
      description: ofxDescription(body),
      signedCents: signed,
      fitId: tag(body, "FITID"),
    });
    if (row) rows.push(row);
  }
  return rows;
}

function ofxDescription(body: string): string {
  const candidates = [tag(body, "MEMO"), tag(body, "NAME"), tag(body, "PAYEE")].filter(
    (value) => value.length > 0,
  );
  const words = candidates.filter((value) => hasWords(value));
  if (words.length > 1) return words.join(" — ");
  if (words.length === 1) return words[0];
  return candidates[0] ?? "Lançamento bancário";
}

function applyTransactionType(amount: number, rawType: string): number {
  const type = rawType.toUpperCase();
  if (/DEBIT|PAYMENT|FEE|SRVCHG|CHECK|ATM|POS|DIRECTDEBIT|REPEATPMT/.test(type)) return -Math.abs(amount);
  if (/CREDIT|DEP|INT|DIV|DIRECTDEP/.test(type)) return Math.abs(amount);
  return amount;
}

function parseCsv(text: string): ParsedMovement[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const sep = detectSeparator(lines);
  const table = lines.map((line) => rejoinDecimals(splitCsvLine(line, sep), sep));
  const headerAt = table.findIndex((cells) =>
    cells.some((cell) => /data|date|descr|histor|valor|amount|debito|credito/.test(fold(cell))),
  );
  const header = headerAt >= 0 ? table[headerAt].map(fold) : [];
  const dateIdx = header.findIndex((cell) => cell.startsWith("data") || cell === "date");
  const debitIdx = header.findIndex((cell) => /debito|saida/.test(cell));
  const creditIdx = header.findIndex((cell) => /^credito$|entrada/.test(cell));
  const amountIdx = header.findIndex((cell) => /valor|amount/.test(cell) && !cell.includes("saldo"));
  const balanceIdx = header.findIndex((cell) => cell.includes("saldo"));
  const body = headerAt >= 0 ? table.slice(headerAt + 1) : table;
  const rows: ParsedMovement[] = [];
  for (const cells of body) {
    const occurredOn = dateIdx >= 0 ? parseDate(cells[dateIdx] ?? "") : firstDate(cells);
    if (!occurredOn) continue;
    const signed = signedFromCells(cells, { debitIdx, creditIdx, amountIdx, balanceIdx });
    if (signed == null) continue;
    const description = bestDescription(cells, { dateIdx, debitIdx, creditIdx, amountIdx, balanceIdx });
    if (!description || /^saldo\b/i.test(fold(description))) continue;
    const row = movementFromParts({ occurredOn, description, signedCents: signed });
    if (row) rows.push(row);
  }
  return rows;
}

function detectSeparator(lines: string[]): string {
  const sample = lines.slice(0, 40);
  let best = ",";
  let bestScore = -1;
  for (const sep of [";", ",", "\t"]) {
    const counts = sample.map((line) => splitCsvLine(line, sep).length).filter((count) => count > 1);
    if (counts.length === 0) continue;
    const frequent = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)];
    const stable = counts.filter((count) => count === frequent).length;
    const score = stable * 10 + frequent;
    if (score > bestScore) {
      best = sep;
      bestScore = score;
    }
  }
  return best;
}

function rejoinDecimals(cells: string[], sep: string): string[] {
  if (sep !== ",") return cells;
  const joined: string[] = [];
  for (let index = 0; index < cells.length; index += 1) {
    const next = cells[index + 1];
    const current = cells[index].replace(/R\$/gi, "").trim();
    if (next && /^\d{2}$/.test(next) && /^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)$/.test(current)) {
      joined.push(`${cells[index]},${next}`);
      index += 1;
    } else joined.push(cells[index]);
  }
  return joined;
}

function firstDate(cells: string[]): string | null {
  for (const cell of cells) {
    const parsed = parseDate(cell);
    if (parsed) return parsed;
  }
  return null;
}

function bestDescription(
  cells: string[],
  used: { dateIdx: number; debitIdx: number; creditIdx: number; amountIdx: number; balanceIdx: number },
): string {
  const skip = new Set(
    [used.dateIdx, used.debitIdx, used.creditIdx, used.amountIdx, used.balanceIdx].filter(
      (index) => index >= 0,
    ),
  );
  const open = cells.filter(
    (cell, index) => !skip.has(index) && cell.trim().length > 0 && parseDate(cell) == null,
  );
  const words = open.filter((cell) => hasWords(cell));
  if (words.length > 1 && words.some((w) => /porq|salario|estorno|devolvido/.test(fold(w))))
    return words.join(" — ");
  const pool = words.length > 0 ? words : open.filter((cell) => parseSignedCents(cell) == null);
  return (
    pool.sort((left, right) => letterCount(right) - letterCount(left) || right.length - left.length)[0] ?? ""
  );
}

function signedFromCells(
  cells: string[],
  index: { debitIdx: number; creditIdx: number; amountIdx: number; balanceIdx: number },
): number | null {
  let signed: number | null = null;
  if (index.debitIdx >= 0 || index.creditIdx >= 0) {
    const debit = index.debitIdx >= 0 ? parseSignedCents(cells[index.debitIdx] ?? "") : null;
    const credit = index.creditIdx >= 0 ? parseSignedCents(cells[index.creditIdx] ?? "") : null;
    if (credit != null && Math.abs(credit) > 0 && (debit == null || Math.abs(debit) === 0))
      signed = Math.abs(credit);
    else if (debit != null && Math.abs(debit) > 0) signed = -Math.abs(debit);
  } else if (index.amountIdx >= 0) signed = parseSignedCents(cells[index.amountIdx] ?? "");
  else {
    const amounts: number[] = [];
    cells.forEach((cell, cellIndex) => {
      if (cellIndex === index.balanceIdx) return;
      const value = parseSignedCents(cell);
      if (value != null) amounts.push(value);
    });
    if (amounts.length > 1) amounts.pop();
    signed = amounts.length > 0 ? amounts[amounts.length - 1] : null;
  }
  const nature = cells.map(fold).find((cell) => /^(d|c|debito|credito)$/.test(cell));
  if (signed != null && nature && /^d/.test(nature)) return -Math.abs(signed);
  if (signed != null && nature && /^c/.test(nature)) return Math.abs(signed);
  return signed;
}

function hasWords(value: string): boolean {
  return /[A-Za-zÀ-ÿ]{3,}/.test(value);
}

function letterCount(value: string): number {
  return value.match(/[A-Za-zÀ-ÿ]/g)?.length ?? 0;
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
  const text = raw.trim().replace(/^"+|"+$/g, "");
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  const brazilian = text.match(/^(\d{2})[/\-.](\d{2})[/\-.](\d{4})(?:\s+\d{2}:\d{2}(?::\d{2})?)?$/);
  const shortYear = text.match(/^(\d{2})[/\-.](\d{2})[/\-.](\d{2})$/);
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})(?:\d{0,6})?(?:\[[^\]]+\])?$/);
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
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function fingerprintOf(row: {
  occurredOn: string;
  kind: string;
  amountCents: number;
  description: string;
  fitId?: string;
}): string {
  const fit = row.fitId?.trim();
  const basis = fit
    ? `fit:${fit}|${row.occurredOn}|${row.amountCents}`
    : `row:${row.occurredOn}|${row.kind}|${row.amountCents}|${fold(row.description)}`;
  return createHash("sha256").update(basis).digest("hex");
}
