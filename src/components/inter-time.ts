import { todayIso } from "@/lib/months";

export type InterTimes = {
  bankAt?: string | null;
  passportAt?: string | null;
  liveResult?: import("@/lib/pluggy").LiveResult["state"] | "unsupported" | null;
  limitedByApp?: boolean;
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
  if (info.limitedByApp)
    return "Passport consultado. Respeitamos o intervalo ou o limite diário do saldo direto.";
  switch (info.liveResult) {
    case "unsupported":
      return "A consulta anterior não confirmou o saldo. Exibindo os dados do Passport.";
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
    case "invalid":
      return "A Pluggy recusou o pedido de saldo. O extrato continua pelo Passport.";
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
  if (info.bankAt) return "Último saldo confirmado pelo banco · " + interTime(info.bankAt);
  return "Exibindo o último saldo disponível no Passport.";
}
