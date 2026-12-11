"use client";

import { useState } from "react";
import { categoriesFor } from "@/lib/categories";
import type { EntryInput, Kind } from "@/lib/ledger";
import { centsToInput, parseBrlToCents } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type EntryDraft = {
  kind: Kind;
  description: string;
  category: string;
  occurredOn: string;
  amountCents: number;
};

type EntryFormProps = {
  idPrefix: string;
  month: string;
  initial?: EntryDraft | null;
  submitLabel: string;
  pending: boolean;
  onSubmit: (value: EntryInput) => void;
  onCancel?: () => void;
};

function defaultDate(month: string): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return today.startsWith(month) ? today : `${month}-01`;
}

export function EntryForm({ idPrefix, month, initial, submitLabel, pending, onSubmit, onCancel }: EntryFormProps) {
  const [kind, setKind] = useState<Kind>(initial?.kind ?? "expense");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState(initial?.category ?? categoriesFor(initial?.kind ?? "expense")[0]);
  const [occurredOn, setOccurredOn] = useState(initial?.occurredOn ?? defaultDate(month));
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amountCents) : "");
  const [error, setError] = useState<string | null>(null);

  function chooseKind(next: Kind) {
    setKind(next);
    const nextPresets = categoriesFor(next);
    const previousPresets = categoriesFor(next === "income" ? "expense" : "income");
    if (category === "" || (previousPresets as readonly string[]).includes(category)) {
      setCategory(nextPresets[0]);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseBrlToCents(amount);
    if (!description.trim()) {
      setError("Escreva o que foi esse valor.");
      return;
    }
    if (!category.trim()) {
      setError("Informe a categoria.");
      return;
    }
    if (amountCents == null) {
      setError("Use um valor como 1850,00.");
      return;
    }
    setError(null);
    onSubmit({
      kind,
      description: description.trim(),
      category: category.trim(),
      occurredOn,
      amountCents,
    });
    if (!initial) {
      setDescription("");
      setAmount("");
    }
  }

  const listId = `${idPrefix}-categories`;

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo do lançamento">
        <Button
          type="button"
          variant={kind === "income" ? "default" : "outline"}
          onClick={() => chooseKind("income")}
          aria-pressed={kind === "income"}
        >
          Entrada
        </Button>
        <Button
          type="button"
          variant={kind === "expense" ? "default" : "outline"}
          onClick={() => chooseKind("expense")}
          aria-pressed={kind === "expense"}
        >
          Saída
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-date`}>Data</Label>
          <Input
            id={`${idPrefix}-date`}
            type="date"
            required
            min="2000-01-01"
            max="2100-12-31"
            value={occurredOn}
            onChange={(event) => setOccurredOn(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-amount`}>Valor</Label>
          <Input
            id={`${idPrefix}-amount`}
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-description`}>Descrição</Label>
        <Input
          id={`${idPrefix}-description`}
          maxLength={80}
          placeholder={kind === "income" ? "Salário, freelance, reembolso" : "Aluguel, mercado, conta de luz"}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-category`}>Categoria</Label>
        <Input
          id={`${idPrefix}-category`}
          list={listId}
          maxLength={40}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        />
        <datalist id={listId}>
          {categoriesFor(kind).map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      </div>
      {error ? <p className="text-sm text-expense">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  );
}
