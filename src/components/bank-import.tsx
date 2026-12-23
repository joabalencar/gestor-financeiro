"use client";

import { useEffect, useState } from "react";
import { InterPanel } from "./inter-panel";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { categoriesFor } from "@/lib/categories";
import { formatBrl } from "@/lib/money";

import { openingPlan, type Opening } from "@/lib/opening";
import type { Move } from "@/lib/reserve";
import type { FinanceEntry } from "@/lib/finance";
import type { ParsedMovement } from "@/lib/statement";
import { reconcile } from "@/lib/reconcile";
import { PIG, REFUND, label, signed } from "@/lib/pocket";
type PreviewRow = ReturnType<typeof reconcile>[number];
export type BankTab = "file" | "api" | "inter";
export function BankImport({
  moves,
  tab,
  setTab,
  hidden = false,
  entries,
  open,
  onOpenChange,
  onImported,
}: {
  moves: Move[];
  tab: BankTab;
  setTab: (next: BankTab) => void;
  hidden?: boolean;
  entries: FinanceEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [check, setCheck] = useState<(Opening & { closing: number }) | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [prefix, setPrefix] = useState<string | null>(null);
  const [minting, setMinting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let ignore = false;
    fetch("/api/bank/token")
      .then(async (response) =>
        response.ok ? ((await response.json()) as { prefix?: string | null }) : null,
      )
      .then((body) => {
        if (!ignore && body) setPrefix(body.prefix ?? null);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [open]);

  const chosen = rows.filter((row) => row.selected && !row.duplicate);

  const plan = check ? openingPlan(check, entries, moves, chosen) : null;
  const correcting = plan?.action === "create" || plan?.action === "replace";
  const disabled = saving || plan?.action === "block" || (!chosen.length && !correcting);
  async function readFile(file: File) {
    setCheck(null);
    setReading(true);
    setRows([]);
    try {
      if (file.size > 12_000_000) throw Error("Divida o extrato em períodos menores.");
      const buffer = await file.arrayBuffer();
      const head = new TextDecoder("utf-8").decode(buffer.slice(0, 240));
      const charset = /1252|latin1|iso-8859-1/i.test(head) ? "windows-1252" : "utf-8";
      const pdf =
        head.startsWith("%PDF-") || file.name.toLowerCase().endsWith(".pdf")
          ? await (await import("@/lib/inter-pdf")).interPdf(buffer)
          : null;
      const raw = pdf?.text ?? new TextDecoder(charset).decode(buffer);
      const text = !pdf && raw.includes("�") ? new TextDecoder("windows-1252").decode(buffer) : raw;
      const response = await fetch("/api/bank/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        rows?: (ParsedMovement & { duplicate: boolean })[];
      } | null;
      if (!response.ok || !body?.rows) {
        toast.error(body?.error ?? "Não foi possível ler o extrato.");
        return;
      }
      if (pdf) {
        if (
          body.rows.length !== pdf.count ||
          body.rows.reduce((n, e) => n + signed(e), pdf.opening) !== pdf.closing
        )
          throw Error("A soma do PDF diverge do saldo. Use OFX ou CSV.");
        setCheck({ start: pdf.start, end: pdf.end, opening: pdf.opening, closing: pdf.closing });
      }
      setRows(reconcile(body.rows, entries));
      const fresh = body.rows.filter((row) => !row.duplicate).length;
      toast.success(
        fresh === 0
          ? "Movimentos já registrados. Confira o saldo inicial."
          : `${fresh} lançamentos novos no extrato.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error && /PDF|Divida/.test(err.message)
          ? err.message
          : "Não foi possível ler o arquivo. Use um PDF textual do Inter sem senha, OFX ou CSV.",
      );
    } finally {
      setReading(false);
    }
  }

  async function commit() {
    if (disabled) return;
    const ids = chosen.map((e) => e.matchId).filter(Boolean);
    if (new Set(ids).size !== ids.length)
      return toast.error("Revise os vínculos repetidos antes de confirmar.");
    setSaving(true);
    let imported = 0;
    let skipped = 0;
    let adjusted = false;
    try {
      const size = check ? 2000 : 400;
      for (let offset = 0; offset < Math.max(1, chosen.length); offset += size) {
        const slice = chosen.slice(offset, offset + size);
        const response = await fetch("/api/bank/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            pdf: check ?? undefined,
            rows: slice.map((row) => ({
              occurredOn: row.occurredOn,
              description: row.description,
              amountCents: row.amountCents,
              kind: row.kind,
              category: row.category,
              externalId: row.externalId,
              matchId: row.matchId,
            })),
          }),
        });
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          imported?: number;
          adjusted?: boolean;
          skipped?: number;
        } | null;
        adjusted ||= !!body?.adjusted;
        imported += body?.imported ?? 0;
        skipped += body?.skipped ?? 0;
        if (!response.ok || body?.error) {
          toast.error(
            (body?.error ?? "Não foi possível lançar o extrato.") +
              (imported ? " Já gravados: " + imported : ""),
          );
          if (imported) onImported();
          return;
        }
      }
      toast.success(
        [
          adjusted ? "Saldo inicial atualizado." : "",
          imported ? imported + " lançamentos gravados." : "",
          skipped ? skipped + " já existiam." : "",
          !adjusted && !imported ? "Nenhum valor duplicado." : "",
        ].join(" "),
      );
      setCheck(null);
      setRows([]);
      onImported();
      onOpenChange(false);
    } catch {
      if (imported) onImported();
      toast.error(
        imported
          ? "Conexão interrompida após " + imported + " lançamentos. Confira a planilha."
          : "Não foi possível lançar o extrato.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function mint() {
    setMinting(true);
    try {
      const response = await fetch("/api/bank/token", { method: "POST" });
      const body = (await response.json().catch(() => null)) as { token?: string; error?: string } | null;
      if (!response.ok || !body?.token) {
        toast.error(body?.error ?? "Não foi possível gerar a chave.");
        return;
      }
      setToken(body.token);
      setPrefix(body.token.slice(0, 7));
    } catch {
      toast.error("Não foi possível gerar a chave.");
    } finally {
      setMinting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving && !reading) onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500" />
            Lançamentos do banco
          </DialogTitle>
          <DialogDescription>
            Confira as categorias e os possíveis pagamentos recorrentes antes de confirmar.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-1 rounded-md bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab("file")}
            className={`h-8 flex-1 rounded text-sm font-medium ${tab === "file" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
          >
            Extrato
          </button>
          <button
            type="button"
            onClick={() => setTab("inter")}
            className={`h-8 flex-1 rounded text-sm font-medium ${tab === "inter" ? "bg-white text-orange-800 shadow-sm" : "text-slate-500"}`}
          >
            Inter · Pluggy
          </button>
          <button
            type="button"
            onClick={() => setTab("api")}
            className={`h-8 flex-1 rounded text-sm font-medium ${tab === "api" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
          >
            API
          </button>
        </div>
        {tab === "inter" ? (
          open ? (
            <InterPanel reload={onImported} hidden={hidden} />
          ) : null
        ) : tab === "file" ? (
          <div className="flex flex-col gap-3">
            <label className="flex h-10 cursor-pointer items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-sm font-medium text-slate-700 hover:bg-slate-100">
              {reading ? "Lendo extrato…" : "Escolher PDF do Inter, OFX ou CSV"}
              <input
                type="file"
                accept=".pdf,application/pdf,.ofx,.csv,.txt,text/csv,application/x-ofx"
                className="sr-only"
                disabled={reading || saving}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            {rows.length > 0 ? (
              <>
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700">
                  <strong>
                    {rows.length} movimentos · {rows.filter((e) => e.duplicate).length} já lançados ·{" "}
                    {chosen.filter((e) => e.matchId).length} a conciliar
                  </strong>
                  <div>
                    {chosen.filter((e) => e.category === PIG).length} transferências do Porquinho ·{" "}
                    {chosen.filter((e) => e.category === REFUND).length} devoluções
                  </div>
                  {check && (
                    <div className="text-emerald-800">
                      PDF conferido · Início {formatBrl(check.opening)} · Final {formatBrl(check.closing)}
                    </div>
                  )}
                  {plan && check && (
                    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2" role="status">
                      <strong>Abertura em {check.start.split("-").reverse().join("/")}</strong>
                      {plan.action === "create" && (
                        <p className="text-blue-800">
                          Ao confirmar, o Gestor incluirá {formatBrl(check.opening)} uma única vez no saldo da
                          conta, fora das receitas e despesas.
                        </p>
                      )}
                      {plan.action === "replace" && (
                        <p className="text-blue-800">
                          O histórico anterior confere. A abertura automática posterior será substituída pelo
                          histórico deste extrato.
                        </p>
                      )}
                      {plan.action === "keep" && (
                        <p>Saldo já contemplado. Nenhuma abertura será adicionada.</p>
                      )}
                      {plan.action === "review" && (
                        <p className="text-amber-800">
                          O histórico registra {formatBrl(plan.balance)}. A diferença de{" "}
                          {formatBrl(check.opening - plan.balance)} não será lançada. Revise em Conferir
                          saldos.
                        </p>
                      )}
                      {plan.action === "block" && (
                        <p className="text-amber-800">
                          Há um saldo inicial posterior. Confira os lançamentos selecionados e a abertura
                          antes de importar este período.
                        </p>
                      )}
                    </div>
                  )}
                  <div>
                    Variação da conta na seleção {formatBrl(chosen.reduce((n, e) => n + signed(e), 0))}
                  </div>
                  {rows.some((e) => e.options.length > 0) && (
                    <p>Confira os vínculos. Conciliar mantém a categoria original e usa a data do banco.</p>
                  )}
                </div>
                <div className="min-h-24 max-h-[38dvh] overflow-auto rounded-xl border border-slate-200">
                  {rows.map((row, index) => {
                    const change = (patch: Partial<PreviewRow>) =>
                      setRows((old) => old.map((r, i) => (i === index ? { ...r, ...patch } : r)));
                    return (
                      <div
                        key={index}
                        className={
                          "border-b border-slate-100 p-3 text-sm " + (row.duplicate ? "opacity-60" : "")
                        }
                      >
                        <label className="flex items-start gap-2">
                          <input
                            className="mt-1 accent-blue-600"
                            type="checkbox"
                            checked={row.selected}
                            disabled={row.duplicate || saving}
                            onChange={(e) => change({ selected: e.target.checked })}
                          />
                          <span className="min-w-0 flex-1 break-words">
                            <span className="block text-xs text-slate-500">
                              {row.occurredOn.split("-").reverse().join("/")} · {label(row)}
                            </span>
                            {row.description}
                          </span>
                          <strong
                            className={
                              row.category === PIG
                                ? "text-blue-700"
                                : row.kind === "expense"
                                  ? "text-red-700"
                                  : "text-emerald-700"
                            }
                          >
                            {formatBrl(signed(row))}
                          </strong>
                        </label>
                        {row.duplicate ? (
                          <small>Já lançado</small>
                        ) : (
                          <div className="mt-2 ml-5 grid gap-1">
                            {row.suspect && (
                              <small className="text-amber-800">
                                Possível duplicidade. Confira antes de incluir.
                              </small>
                            )}
                            {row.options.length > 0 && (
                              <select
                                aria-label="Conciliar lançamento"
                                className="h-9 w-full rounded border border-blue-200 bg-blue-50 px-1 text-xs"
                                value={row.matchId ?? ""}
                                onChange={(e) => change({ matchId: e.target.value || undefined })}
                              >
                                <option value="">Criar novo lançamento</option>
                                {row.options.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    Conciliar · {o.description} ·{" "}
                                    {o.occurredOn.split("-").reverse().join("/")} · {o.status}
                                  </option>
                                ))}
                              </select>
                            )}
                            {!row.matchId && (
                              <select
                                aria-label={"Categoria de " + row.description}
                                className="h-9 w-full rounded border border-slate-200 px-1 text-xs"
                                value={row.category}
                                onChange={(e) => change({ category: e.target.value, learned: false })}
                              >
                                {categoriesFor(row.kind).map((c) => (
                                  <option key={c}>{c}</option>
                                ))}
                              </select>
                            )}
                            {row.learned && <small>Sugestão do histórico familiar</small>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <Button type="button" disabled={disabled} onClick={() => void commit()}>
                  {saving
                    ? "Lançando…"
                    : correcting
                      ? chosen.length
                        ? "Confirmar saldo e lançamentos"
                        : "Atualizar apenas saldo inicial"
                      : `Lançar ${chosen.length} ${chosen.length === 1 ? "movimento" : "movimentos"}`}
                </Button>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Use o PDF com texto do Inter, sem senha, ou o extrato OFX ou CSV do seu banco. O PDF é lido no
                dispositivo. Apenas as linhas extraídas seguem para o Gestor.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>
              Gere uma chave e envie os movimentos para{" "}
              <span className="font-medium">POST /api/bank/ingest</span>. Valor positivo entra como receita.
              Valor negativo entra como despesa. Repetir o mesmo <span className="font-medium">id</span> não
              duplica o lançamento.
            </p>
            <p className="text-xs text-slate-500">
              {prefix ? `Chave atual começa com ${prefix}.` : "Nenhuma chave gerada ainda."} Gerar outra chave
              apaga a anterior.
            </p>
            <Button type="button" variant="outline" disabled={minting} onClick={() => void mint()}>
              {minting ? "Gerando…" : prefix ? "Gerar outra chave" : "Gerar chave"}
            </Button>
            {token ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-900">Copie agora. A chave não aparece de novo.</p>
                <code className="mt-2 block break-all text-xs text-slate-900">{token}</code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    void navigator.clipboard.writeText(token).then(() => toast.success("Chave copiada."));
                  }}
                >
                  Copiar chave
                </Button>
              </div>
            ) : null}
            <pre className="overflow-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">{`POST /api/bank/ingest
Authorization: Bearer gf_sua_chave

{
  "transactions": [
    { "id": "banco-1", "date": "2026-12-01", "description": "PIX recebido", "amount": 1500 },
    { "id": "banco-2", "date": "2026-12-02", "description": "Supermercado", "amount": -189.9 }
  ]
}`}</pre>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
