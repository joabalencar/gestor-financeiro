"use client";

import { useState, type FormEvent } from "react";
import { Logo } from "./dashboard";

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
    <div className="gf-app">
      <header className="upper">
        <div className="mast">
          <Logo />
        </div>
      </header>
      <main className="gf-gate">
        <div>
          <h1>Finanças da família</h1>
          <p className="gf-note">Acompanhe seus lançamentos, pagamentos e reserva em uma conta compartilhada.</p>
        </div>
        <div className="gf-switch">
          <button
            type="button"
            aria-pressed={mode === "create"}
            onClick={() => {
              setError(null);
              setMode("create");
            }}
          >
            Criar conta
          </button>
          <button
            type="button"
            aria-pressed={mode === "enter"}
            onClick={() => {
              setError(null);
              setMode("enter");
            }}
          >
            Entrar com código
          </button>
        </div>
        <form onSubmit={(event) => void submit(event)} className="gf-fields">
          {mode === "enter" ? (
            <label className="flex flex-col gap-1 text-sm text-slate-700">
              Código da família
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                required
                autoComplete="off"
                className="h-10 rounded-md border border-slate-300 px-3 tracking-widest uppercase"
              />
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            Seu nome
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={40}
              autoComplete="name"
              className="h-10 rounded-md border border-slate-300 px-3"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            Senha
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={6}
              maxLength={72}
              placeholder="Mínimo de 6 caracteres"
              type="password"
              autoComplete={mode === "create" ? "new-password" : "current-password"}
              className="h-10 rounded-md border border-slate-300 px-3"
            />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button type="submit" disabled={pending} className="gf-submit">
            {pending ? "Entrando…" : mode === "create" ? "Criar e gerar o código" : "Entrar"}
          </button>
          <p className="text-xs text-slate-500">
            {mode === "create"
              ? "Depois de criar a conta, toque no perfil no alto da tela para copiar o código da família."
              : "Use o código da família. Um nome novo cria outro membro. Para retornar, use o mesmo nome e senha."}
          </p>
        </form>
      </main>
    </div>
  );
}
