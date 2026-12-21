"use client";

import { useEffect, useState } from "react";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { categoriesFor } from "@/lib/categories";
import { formatBrl } from "@/lib/money";

type Kind = "income" | "expense";

type PreviewRow = {
  occurredOn: string;
  description: string;
  amountCents: number;
  kind: Kind;
  category: string;
  fingerprint: string;
  externalId?: string;
  duplicate: boolean;
  selected: boolean;
};

export function BankImport({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [tab, setTab] = useState<"file" | "api">("file");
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
      .then(async (response) => (response.ok ? ((await response.json()) as { prefix?: string | null }) : null))
      .then((body) => {
        if (!ignore && body) setPrefix(body.prefix ?? null);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [open]);

  const chosen = rows.filter((row) => row.selected && !row.duplicate);

  async function readFile(file: File) {
    setReading(true);
    setRows([]);
    try {
      const buffer = await file.arrayBuffer();
      const head = new TextDecoder("utf-8").decode(buffer.slice(0, 240));
      const charset = /1252|latin1|iso-8859-1/i.test(head) ? "windows-1252" : "utf-8";
      const text = new TextDecoder(charset).decode(buffer);
      const response = await fetch("/api/bank/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        rows?: Omit<PreviewRow, "selected">[];
      } | null;
      if (!response.ok || !body?.rows) {
        toast.error(body?.error ?? "Não foi possível ler o extrato.");
        return;
      }
      setRows(body.rows.map((row) => ({ ...row, selected: !row.duplicate })));
      const fresh = body.rows.filter((row) => !row.duplicate).length;
      toast.success(
        fresh === 0 ? "Esses lançamentos já estão na planilha." : `${fresh} lançamentos novos no extrato.`,
      );
    } catch {
      toast.error("Não foi possível ler o arquivo.");
    } finally {
      setReading(false);
    }
  }

  async function commit() {
    if (chosen.length === 0) return;
    setSaving(true);
    let imported = 0;
    let skipped = 0;
    try {
      for (let offset = 0; offset < chosen.length; offset += 400) {
        const slice = chosen.slice(offset, offset + 400);
        const response = await fetch("/api/bank/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            rows: slice.map((row) => ({
              occurredOn: row.occurredOn,
              description: row.description,
              amountCents: row.amountCents,
              kind: row.kind,
              category: row.category,
              externalId: row.externalId,
            })),
          }),
        });
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          imported?: number;
          skipped?: number;
        } | null;
        imported += body?.imported ?? 0;
        skipped += body?.skipped ?? 0;
        if (!response.ok || body?.error) {
          toast.error(
            (body?.error ?? "Não foi possível lançar o extrato.") + (imported ? " Já gravados: " + imported : ""),
          );
          if (imported) onImported();
          return;
        }
      }
      toast.success(`${imported} lançamentos gravados${skipped > 0 ? `. ${skipped} já existiam.` : "."}`);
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500" />
            Lançamentos do banco
          </DialogTitle>
          <DialogDescription>
            O banco não entrega a senha da conta para um aplicativo pessoal. Exporte o OFX ou CSV no app do banco,
            ou envie os movimentos para a API com uma chave sua. O que já foi lançado não entra de novo.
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
            onClick={() => setTab("api")}
            className={`h-8 flex-1 rounded text-sm font-medium ${tab === "api" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
          >
            API
          </button>
        </div>
        {tab === "file" ? (
          <div className="flex flex-col gap-3">
            <label className="flex h-10 cursor-pointer items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-sm font-medium text-slate-700 hover:bg-slate-100">
              {reading ? "Lendo extrato…" : "Escolher OFX ou CSV"}
              <input
                type="file"
                accept=".ofx,.csv,.txt,text/csv,application/x-ofx"
                className="sr-only"
                disabled={reading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            {rows.length > 0 ? (
              <>
                <div className="max-h-72 overflow-auto rounded-md border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <tbody>
                      {rows.map((row, index) => (
                        <tr
                          key={`${row.fingerprint}-${index}`}
                          className={row.duplicate ? "text-slate-400" : "text-slate-800"}
                        >
                          <td className="w-8 px-2 py-1.5">
                            <input
                              type="checkbox"
                              checked={row.selected && !row.duplicate}
                              disabled={row.duplicate}
                              aria-label={`Lançar ${row.description}`}
                              onChange={(event) => {
                                const selected = event.target.checked;
                                setRows((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, selected } : item,
                                  ),
                                );
                              }}
                            />
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                            {row.occurredOn.split("-").reverse().join("/")}
                          </td>
                          <td className="px-2 py-1.5 break-words">{row.description}</td>
                          <td
                            className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${row.kind === "expense" ? "text-red-700" : "text-emerald-700"}`}
                          >
                            {row.kind === "expense" ? "−" : "+"}
                            {formatBrl(row.amountCents)}
                          </td>
                          <td className="px-2 py-1.5">
                            {row.duplicate ? (
                              <span className="text-xs">Já lançado</span>
                            ) : (
                              <select
                                aria-label={`Categoria de ${row.description}`}
                                value={row.category}
                                className="h-8 max-w-36 rounded border border-slate-200 bg-white px-1 text-xs"
                                onChange={(event) => {
                                  const category = event.target.value;
                                  setRows((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index ? { ...item, category } : item,
                                    ),
                                  );
                                }}
                              >
                                {categoriesFor(row.kind).map((category) => (
                                  <option key={category}>{category}</option>
                                ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Button type="button" disabled={saving || chosen.length === 0} onClick={() => void commit()}>
                  {saving
                    ? "Lançando…"
                    : `Lançar ${chosen.length} ${chosen.length === 1 ? "movimento" : "movimentos"}`}
                </Button>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                No aplicativo do banco, exporte o extrato em OFX ou CSV. Nubank, Inter, Itaú, Banco do Brasil,
                Bradesco e Caixa oferecem esse arquivo.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>
              Gere uma chave e envie os movimentos para <span className="font-medium">POST /api/bank/ingest</span>.
              Valor positivo entra como receita. Valor negativo entra como despesa. Repetir o mesmo{" "}
              <span className="font-medium">id</span> não duplica o lançamento.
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
