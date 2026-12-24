"use client";
import { useState, useEffect } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { todayIso } from "@/lib/months";
import { formatBrl } from "@/lib/money";
import { categoriesFor } from "@/lib/categories";
import { toast } from "sonner";
import { interMessage, interNotice, interTime, type InterTimes } from "./inter-time";

type Row = {
  remote: string;
  occurredOn: string;
  amountCents: number;
  kind: "income" | "expense";
  description: string;
  category: string;
  state: "private" | "published" | "ignored" | "review";
};
type Info = InterTimes & {
  ready: boolean;
  active?: boolean;
  member?: string;
  other?: boolean;
  since?: string;
  share?: boolean;
  last?: string;
  balance?: number | null;
  warning?: string;
  list?: Row[];
};
async function request(body?: object) {
  const res = await fetch(
    "/api/pluggy",
    body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Não foi possível atualizar.");
  return data as Info;
}
const names = {
  private: "Privado",
  published: "Na planilha",
  ignored: "Ignorado",
  review: "Conferir antes de lançar",
};
export function InterPanel({ reload, hidden = false }: { reload: () => void; hidden?: boolean }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(todayIso);
  const [share, setShare] = useState(false);
  const [cats, setCats] = useState<Record<string, string>>({});
  useEffect(() => {
    let ignore = false;
    request()
      .then((x) => {
        if (!ignore) setInfo(x);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, []);
  async function update(action: string, row?: Row) {
    setBusy(true);
    setError("");
    try {
      const next = await request({
        action,
        since: info?.since ?? date,
        share,
        remote: row?.remote,
        category: row ? (cats[row.remote] ?? row.category) : undefined,
      });
      setInfo(next);
      setShare(false);
      reload();
      if (action === "sync" || action === "start") toast(interNotice(next) || interMessage(next));
      else
        toast.success(
          action === "pause"
            ? "Sincronização pausada."
            : action === "include" || action === "ignore"
              ? "Revisão salva."
              : "Consulta concluída.",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verifique a conexão.");
      reload();
      await request()
        .then(setInfo)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  async function copySetup() {
    try {
      const random = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      await navigator.clipboard.writeText(
        [
          "PLUGGY_MEMBER_ID=" + info?.member,
          "CRON_SECRET=" + random,
          "PLUGGY_CLIENT_ID=",
          "PLUGGY_CLIENT_SECRET=",
          "PLUGGY_ITEM_ID=",
        ].join("\n"),
      );
      toast.success("Modelo copiado. Cole apenas nas variáveis de produção da Vercel.");
    } catch {
      setError("Autorize a cópia no navegador e tente novamente.");
    }
  }
  return (
    <section className="grid min-w-0 gap-3 text-sm text-slate-700">
      <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-base text-orange-950">Inter · Conta corrente</strong>
          <span className="text-xs font-medium">
            {info?.active ? "Automática" : info?.ready ? "Pausada" : "Configuração"}
          </span>
        </div>
        {info?.last && (
          <>
            <div className="mt-2 text-2xl font-semibold text-slate-900">
              {typeof info.balance === "number"
                ? hidden
                  ? "R$ ••••"
                  : formatBrl(info.balance)
                : "Saldo indisponível"}
            </div>
            <p className="text-xs">
              {info.bankAt ? "Saldo informado pelo Inter · " + interTime(info.bankAt) : "Saldo do Passport"}
              {" · sem o Porquinho"}
            </p>
            <p className="mt-2 text-xs font-medium">
              {info.passportAt
                ? "Conexão atualizada no Passport · " + interTime(info.passportAt)
                : "Horário da atualização no Passport indisponível"}
            </p>
            <p className="mt-1 text-xs">
              Extrato consultado em{" "}
              {new Date(info.last).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · desde{" "}
              {info.since?.split("-").reverse().join("/")}
            </p>
            {info.active && interNotice(info) && (
              <p className="mt-2 text-xs font-medium" role="status">
                {interNotice(info)}
              </p>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!info && !error && <p>Consultando configuração…</p>}
      {info &&
        !info.ready &&
        (info.other ? (
          <p>Somente o perfil vinculado ao Inter pode consultar esta conexão.</p>
        ) : (
          <>
            <p>
              Entre com o perfil do titular. Copie o modelo e cole no primeiro campo de variáveis de ambiente
              da Vercel, somente em <strong>Production</strong>.
            </p>
            <Button onClick={copySetup}>Copiar configuração da Vercel</Button>
            <p>
              O modelo vincula seu perfil e gera uma chave para o agendamento. Complete os três campos
              PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_ID na Vercel com os valores do Passport,
              salve e faça um novo deploy.
            </p>
            <small className="text-slate-600">
              Não envie o modelo por mensagem. Nunca coloque as chaves no código ou no backup.
            </small>
          </>
        ))}
      {info?.ready && (
        <>
          {info.warning && !error && (
            <p role="alert" className="text-amber-800">
              {info.warning}
            </p>
          )}
          <p className="flex gap-2 text-xs">
            <ShieldCheck className="size-4 shrink-0" />
            {info.share
              ? "Novas movimentações confirmadas vão para a planilha da família."
              : "Só o titular vê o saldo bancário aqui e no Início. A planilha continua com o saldo calculado pelos lançamentos."}
          </p>
          {info.active ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => update("sync")}>
                <RefreshCw className={busy ? "animate-spin" : ""} />
                Sincronizar agora
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => update("pause")}>
                Pausar
              </Button>
            </div>
          ) : (
            <>
              {!info.since && (
                <label className="grid gap-1 font-medium">
                  Começar em
                  <input
                    className="rounded-lg border p-2"
                    type="date"
                    min="2000-01-01"
                    max={todayIso()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                  <small>
                    Para continuar um extrato já importado, use o dia seguinte ao último período conferido.
                  </small>
                </label>
              )}
              <label className="flex items-start gap-2 rounded-lg border p-3 text-xs">
                <input
                  className="mt-0.5"
                  type="checkbox"
                  checked={share}
                  onChange={(e) => setShare(e.target.checked)}
                />
                <span>
                  Confirmo que meu plano permite compartilhar com todos os membros da família e autorizo
                  lançar novas transações na planilha. Movimentos privados anteriores permanecem privados.
                </span>
              </label>
              <Button disabled={busy || !date} onClick={() => update("start")}>
                {busy
                  ? "Consultando…"
                  : share
                    ? "Ativar e lançar na planilha"
                    : "Ativar sincronização privada"}
              </Button>
            </>
          )}
          <p className="text-xs text-slate-500">
            Verificamos o Passport ao abrir o app e por volta das 8h de Brasília. O saldo pode chegar antes
            dos lançamentos. Até 6 consultas diretas por dia, com intervalo mínimo de 2 minutos. Use Pausar
            para mudar o modo.
          </p>
          {info.list && (
            <div className="max-h-[36dvh] min-w-0 overflow-y-auto rounded-xl border">
              <div className="bg-slate-50 p-2 text-xs font-semibold">
                Até 200 movimentos · revisões primeiro
              </div>
              {info.list.length === 0 && <p className="p-3">Nenhum lançamento efetivado no período.</p>}
              {info.list.map((r) => (
                <div key={r.remote} className="grid gap-1 border-t p-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 break-words font-medium">{r.description}</span>
                    <strong className="whitespace-nowrap">
                      {hidden ? "R$ ••••" : formatBrl(r.kind === "income" ? r.amountCents : -r.amountCents)}
                    </strong>
                  </div>
                  <span>
                    {r.occurredOn.split("-").reverse().join("/")} · {r.category} · {names[r.state]}
                  </span>
                  {r.state === "review" && info.share && (
                    <>
                      <p className="text-amber-800">
                        Confira se já existe na planilha. Incluir cria um novo lançamento.
                      </p>
                      <select
                        className="rounded border p-2"
                        aria-label="Categoria"
                        value={cats[r.remote] ?? r.category}
                        onChange={(e) => setCats({ ...cats, [r.remote]: e.target.value })}
                      >
                        {categoriesFor(r.kind).map((cat) => (
                          <option key={cat}>{cat}</option>
                        ))}
                      </select>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => update("ignore", r)}
                        >
                          Ignorar
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => update("include", r)}>
                          Incluir
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
