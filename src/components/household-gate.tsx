"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function HouseholdGate({ onReady }: { onReady: () => void }) {
  const [mode, setMode] = useState<"create" | "enter">("create");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, name, password, code }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Não foi possível entrar.");
        return;
      }
      onReady();
    } catch {
      setError("Não foi possível entrar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-full bg-slate-100">
      <header className="bg-slate-900 pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex h-14 max-w-lg items-center gap-3 px-4">
          <span className="flex size-8 items-center justify-center rounded-md bg-blue-700 text-sm font-bold">GF</span>
          <p className="text-sm font-semibold">Gestor Financeiro Pessoal</p>
        </div>
      </header>
      <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-8">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Uma conta para os dois celulares</h1>
          <p className="mt-2 text-sm text-slate-600">
            Você importa o extrato no seu celular. Sua esposa entra com o código da família e vê os mesmos gastos, sem instalar o aplicativo do banco.
          </p>
        </div>
        <div className="flex gap-1 rounded-md bg-slate-200 p-1">
          <button type="button" onClick={() => setMode("create")} className={`h-9 flex-1 rounded text-sm font-medium ${mode === "create" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>
            Criar a conta
          </button>
          <button type="button" onClick={() => setMode("enter")} className={`h-9 flex-1 rounded text-sm font-medium ${mode === "enter" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>
            Entrar com código
          </button>
        </div>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
          {mode === "enter" ? (
            <label className="flex flex-col gap-1 text-sm text-slate-700">
              Código da família
              <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoComplete="off" className="h-10 rounded-md border border-slate-300 px-3 tracking-widest uppercase" />
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            Seu nome
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className="h-10 rounded-md border border-slate-300 px-3" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            Senha
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete={mode === "create" ? "new-password" : "current-password"} className="h-10 rounded-md border border-slate-300 px-3" />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <Button type="submit" disabled={pending} className="bg-blue-700 text-white hover:bg-blue-800">
            {pending ? "Entrando…" : mode === "create" ? "Criar e gerar o código" : "Entrar"}
          </Button>
          <p className="text-xs text-slate-500">
            {mode === "create"
              ? "Depois de criar, o código aparece no topo. Mande esse código para ela."
              : "Use o mesmo código nos dois celulares. Cada um entra com o próprio nome e a própria senha."}
          </p>
        </form>
      </main>
    </div>
  );
}
