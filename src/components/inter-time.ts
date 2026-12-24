import { todayIso } from "@/lib/months";

export type InterTimes = {
  bankAt?: string | null;
  passportAt?: string | null;
  liveResult?: import("@/lib/pluggy").LiveResult["state"] | "unsupported" | "invalid" | null;
  limitedByApp?: boolean;
  passportOnly?: boolean;
  passportChanged?: boolean;
};

export function interTime(value: string) {
  const stamp = new Date(value);
  const short = todayIso(stamp) === todayIso();
  return stamp.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    ...(!short && { day: "2-digit", month: "2-digit" }),
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function interNotice(info: InterTimes) {
  switch (info.liveResult) {
    case "invalid":
    case "unsupported":
      return "A consulta anterior não confirmou o saldo. Exibindo os dados do Passport.";
    case "indirect":
      return "A conexão que a Pluggy disponibilizou ao Gestor não permite saldo direto via Open Finance. Para antecipar a atualização, abra o Passport e atualize o Inter.";
    case "parameters":
      return "A Pluggy indicou um parâmetro inválido no pedido de saldo (INVALID_PARAMETERS). O extrato continua disponível.";
    case "bankRejected":
      return "A instituição recusou a consulta direta (BALANCE_INVALID_REQUEST). O extrato continua pelo Passport.";
    case "badRequest":
      return "A Pluggy recusou a consulta direta sem indicar um motivo reconhecido. O extrato continua pelo Passport.";
    case "consent":
      return "A instituição recusou o consentimento para o saldo. Confira a autorização no Passport.";
    case "permission":
      return "A chave da Pluggy não tem permissão para consultar o saldo direto. O Passport continua ativo.";
    case "plan":
      return "A Pluggy informou uma restrição do plano. Mantivemos o Passport sem contratar outro plano.";
    case "connector":
      return "A Pluggy informou que a conexão não aceita saldo direto. O extrato continua pelo Passport.";
    case "denied":
      return "Acesso ao saldo direto negado (403). O motivo não foi confirmado. Usando o Passport.";
    case "missing":
      return "A Pluggy não encontrou a conta ou o saldo para consulta direta (404). Usando o Passport.";
    case "limited":
      return "Limite de consultas do banco atingido. Mantivemos o último saldo disponível.";
    case "stale":
      return "O banco devolveu uma atualização antiga. Mantivemos o último saldo disponível.";
    case "unavailable":
      return "Consulta direta indisponível. Mantivemos o último saldo disponível.";
    default:
      return "";
  }
}

export function interMessage(info: InterTimes) {
  if (info.limitedByApp) return "Passport consultado. A consulta direta está no intervalo de espera.";
  if (info.passportOnly) {
    const time = info.passportAt ? " · " + interTime(info.passportAt) : "";
    return (info.passportChanged ? "Novos dados do Passport" : "Passport sem dados novos") + time;
  }
  const notice = interNotice(info);
  if (notice) return notice;
  if (info.bankAt) return "Último saldo confirmado pelo banco · " + interTime(info.bankAt);
  return "Exibindo o último saldo disponível no Passport.";
}

// A short-lived, per-tab return marker. No credentials or bank data.
const marker = "gf:passport:return";
let opened = 0;
export function markPassportVisit() {
  opened = Date.now();
  try {
    sessionStorage.setItem(marker, String(opened));
  } catch {
    /* in-memory fallback */
  }
}
export function returnedFromPassport() {
  if (document.visibilityState !== "visible") return false;
  let at = opened;
  opened = 0;
  try {
    at = at || Number(sessionStorage.getItem(marker));
    sessionStorage.removeItem(marker);
  } catch {
    /* session storage can be disabled */
  }
  const elapsed = Date.now() - at;
  return at > 0 && elapsed >= 0 && elapsed < 30 * 60_000;
}
