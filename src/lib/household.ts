import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";

const COOKIE = "gf_session";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type HouseholdSession = {
  name: string;
  householdId: string;
  householdName: string;
  code: string;
};

type MemberRow = {
  id: string;
  householdId: string;
  name: string;
  passwordHash: string;
  householdName: string;
  code: string;
};

export async function createHousehold(input: { name: string; password: string }): Promise<{ error: string } | { token: string; session: HouseholdSession }> {
  const name = cleanName(input.name);
  const password = cleanPassword(input.password);
  if (!name) return { error: "Diga o seu nome." };
  if (!password) return { error: "A senha precisa ter pelo menos 6 caracteres." };
  const householdId = crypto.randomUUID();
  const code = makeCode();
  const memberId = crypto.randomUUID();
  await sql(
    `insert into households (id, name, join_code) values ($1, $2, $3)`,
    [householdId, "Conta da família", code],
  );
  await sql(
    `insert into members (id, household_id, name, name_key, password_hash) values ($1, $2, $3, $4, $5)`,
    [memberId, householdId, name, nameKey(name), hashPassword(password)],
  );
  const token = await openSession(memberId, householdId);
  return { token, session: { name, householdId, householdName: "Conta da família", code: formatCode(code) } };
}

export async function enterHousehold(input: { code: string; name: string; password: string }): Promise<{ error: string } | { token: string; session: HouseholdSession }> {
  const name = cleanName(input.name);
  const password = cleanPassword(input.password);
  const code = normalizeCode(input.code);
  if (code.length !== 8) return { error: "O código da família tem 8 caracteres." };
  if (!name) return { error: "Diga o seu nome." };
  if (!password) return { error: "A senha precisa ter pelo menos 6 caracteres." };
  const homes = await sql<{ id: string; name: string }>(
    `select id, name from households where join_code = $1`,
    [code],
  );
  const home = homes[0];
  if (!home) return { error: "Não encontrei essa conta da família." };
  const members = await sql<{ id: string; name: string; password_hash: string }>(
    `select id, name, password_hash from members where household_id = $1 and name_key = $2`,
    [home.id, nameKey(name)],
  );
  const member = members[0];
  if (member) {
    if (!verifyPassword(password, member.password_hash)) return { error: "A senha não confere." };
    const token = await openSession(member.id, home.id);
    return { token, session: { name: member.name, householdId: home.id, householdName: home.name, code: formatCode(code) } };
  }
  const count = await sql<{ n: number }>(`select count(*)::int as n from members where household_id = $1`, [home.id]);
  if (Number(count[0]?.n ?? 0) >= 6) return { error: "Essa conta já tem gente demais." };
  const memberId = crypto.randomUUID();
  await sql(
    `insert into members (id, household_id, name, name_key, password_hash) values ($1, $2, $3, $4, $5)`,
    [memberId, home.id, name, nameKey(name), hashPassword(password)],
  );
  const token = await openSession(memberId, home.id);
  return { token, session: { name, householdId: home.id, householdName: home.name, code: formatCode(code) } };
}

export async function revokeSession(request: Request): Promise<void> {
  const token = readCookie(request, COOKIE);
  if (!token) return;
  await sql(`delete from sessions where token_hash = $1`, [hashToken(token)]);
}

export async function readSession(request: Request): Promise<(HouseholdSession & {memberId:string}) | null> {
  const token = readCookie(request, COOKIE);
  if (!token || token.length < 20 || token.length > 120) return null;
  const rows = await sql<MemberRow>(
    `select m.id, m.name, m.password_hash as "passwordHash", h.id as "householdId", h.name as "householdName", h.join_code as code
     from sessions s
     join members m on m.id = s.member_id
     join households h on h.id = s.household_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return { memberId:row.id,name: row.name, householdId: row.householdId, householdName: row.householdName, code: formatCode(row.code) };
}

export function sessionCookie(token: string, request: Request): string {
  return cookieValue(token, request, 60 * 60 * 24 * 90);
}

export function clearSessionCookie(request: Request): string {
  return cookieValue("", request, 0);
}

function cookieValue(token: string, request: Request, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:";
  const parts = [`${COOKIE}=${token}`, "HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

async function openSession(memberId: string, householdId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
  await sql(
    `insert into sessions (token_hash, member_id, household_id, expires_at) values ($1, $2, $3, $4::timestamptz)`,
    [hashToken(token), memberId, householdId, expires],
  );
  return token;
}

function makeCode(): string {
  const bytes = randomBytes(8);
  return [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

function formatCode(code: string): string {
  const plain = normalizeCode(code);
  return `${plain.slice(0, 4)}-${plain.slice(4)}`;
}

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function cleanName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40) return null;
  return name;
}

function cleanPassword(raw: string): string | null {
  if (raw.length < 6 || raw.length > 72) return null;
  return raw;
}

function nameKey(name: string): string {
  return name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("base64url");
  const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 }).toString("base64url");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const actual = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hash, "base64url");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function readCookie(request: Request, name: string): string {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}
