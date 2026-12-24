import { todayIso } from "@/lib/months";

export type InterTimes = {
  bankAt?: string | null;
  passportAt?: string | null;
  liveResult?: "ok" | "limited" | "stale" | "unsupported" | "unavailable" | null;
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
      return "A Pluggy não liberou a consulta direta. O extrato continua pelo Passport.";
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
