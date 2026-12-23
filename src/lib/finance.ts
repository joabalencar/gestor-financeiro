import { incomeOf, expenseOf } from "./pocket";
export type TxKind = "income" | "expense";
export type TxStatus = "pago" | "pendente";
export type AccumulateMode = "positive_only" | "continuous_net";
export type AccumulateScope = "all" | "paid_only";

export type FinanceEntry = {
  id: string;
  kind: TxKind;
  description: string;
  category: string;
  status: TxStatus;
  amountCents: number;
  occurredOn: string;
  sample: boolean;
  fingerprint?: string;
  recordedBy?: string;
  source?: "Inter" | "Arquivo" | "API" | "Manual";
};

export type AccumulateSettings = {
  enabled: boolean;
  mode: AccumulateMode;
  scope: AccumulateScope;
};

export type MonthLedgerRow = {
  ym: string;
  incomeAll: number;
  expenseAll: number;
  incomeCount: number;
  incomePaid: number;
  expensePaid: number;
  incomeEffective: number;
  expenseEffective: number;
  netEffective: number;
  carriedBalance: number;
  accumulatedBalance: number;
};

export const DEFAULT_SETTINGS: AccumulateSettings = {
  enabled: true,
  mode: "positive_only",
  scope: "all",
};

export const EXAMPLE_ENTRIES: Omit<FinanceEntry, "sample">[] = [
  {
    id: "ex-10-1",
    kind: "income",
    occurredOn: "2026-10-05",
    description: "Salário Mensal",
    category: "Salário",
    status: "pago",
    amountCents: 520000,
  },
  {
    id: "ex-10-2",
    kind: "income",
    occurredOn: "2026-10-18",
    description: "Plantão Fim de Semana",
    category: "Renda Extra/Plantão",
    status: "pago",
    amountCents: 65000,
  },
  {
    id: "ex-10-3",
    kind: "expense",
    occurredOn: "2026-10-07",
    description: "Aluguel e Condomínio",
    category: "Moradia",
    status: "pago",
    amountCents: 175000,
  },
  {
    id: "ex-10-4",
    kind: "expense",
    occurredOn: "2026-10-12",
    description: "Supermercado do Mês",
    category: "Alimentação",
    status: "pago",
    amountCents: 98000,
  },
  {
    id: "ex-10-5",
    kind: "expense",
    occurredOn: "2026-10-15",
    description: "Energia, Água e Internet",
    category: "Contas Fixas",
    status: "pago",
    amountCents: 45000,
  },
  {
    id: "ex-10-6",
    kind: "expense",
    occurredOn: "2026-10-22",
    description: "Combustível",
    category: "Transporte",
    status: "pago",
    amountCents: 42000,
  },
  {
    id: "ex-10-7",
    kind: "expense",
    occurredOn: "2026-10-27",
    description: "Jantar e Cinema",
    category: "Lazer",
    status: "pago",
    amountCents: 40000,
  },
  {
    id: "ex-11-1",
    kind: "income",
    occurredOn: "2026-11-05",
    description: "Salário Mensal",
    category: "Salário",
    status: "pago",
    amountCents: 520000,
  },
  {
    id: "ex-11-2",
    kind: "income",
    occurredOn: "2026-11-20",
    description: "Freelance Consultoria",
    category: "Renda Extra/Plantão",
    status: "pago",
    amountCents: 105000,
  },
  {
    id: "ex-11-3",
    kind: "expense",
    occurredOn: "2026-11-07",
    description: "Aluguel e Condomínio",
    category: "Moradia",
    status: "pago",
    amountCents: 175000,
  },
  {
    id: "ex-11-4",
    kind: "expense",
    occurredOn: "2026-11-11",
    description: "Supermercado e Açougue",
    category: "Alimentação",
    status: "pago",
    amountCents: 102000,
  },
  {
    id: "ex-11-5",
    kind: "expense",
    occurredOn: "2026-11-15",
    description: "Energia, Água e Internet",
    category: "Contas Fixas",
    status: "pago",
    amountCents: 44000,
  },
  {
    id: "ex-11-6",
    kind: "expense",
    occurredOn: "2026-11-24",
    description: "Combustível e Estacionamento",
    category: "Transporte",
    status: "pago",
    amountCents: 41000,
  },
  {
    id: "ex-11-7",
    kind: "expense",
    occurredOn: "2026-11-28",
    description: "Farmácia e Exames",
    category: "Saúde",
    status: "pago",
    amountCents: 45000,
  },
  {
    id: "ex-12-1",
    kind: "income",
    occurredOn: "2026-12-05",
    description: "Salário Mensal",
    category: "Salário",
    status: "pago",
    amountCents: 520000,
  },
  {
    id: "ex-12-2",
    kind: "income",
    occurredOn: "2026-12-10",
    description: "2ª Parcela 13º + Plantão",
    category: "Renda Extra/Plantão",
    status: "pago",
    amountCents: 235000,
  },
  {
    id: "ex-12-3",
    kind: "expense",
    occurredOn: "2026-12-07",
    description: "Aluguel e Condomínio",
    category: "Moradia",
    status: "pago",
    amountCents: 175000,
  },
  {
    id: "ex-12-4",
    kind: "expense",
    occurredOn: "2026-12-11",
    description: "Supermercado do Mês",
    category: "Alimentação",
    status: "pago",
    amountCents: 115000,
  },
  {
    id: "ex-12-5",
    kind: "expense",
    occurredOn: "2026-12-15",
    description: "Energia, Água e Internet",
    category: "Contas Fixas",
    status: "pendente",
    amountCents: 46580,
  },
  {
    id: "ex-12-6",
    kind: "expense",
    occurredOn: "2026-12-18",
    description: "Combustível Viagem",
    category: "Transporte",
    status: "pendente",
    amountCents: 42000,
  },
  {
    id: "ex-12-7",
    kind: "expense",
    occurredOn: "2026-12-22",
    description: "Presentes e Confraternização",
    category: "Lazer",
    status: "pendente",
    amountCents: 45000,
  },
];

export const EXAMPLE_BUDGETS: Record<string, number> = {
  Moradia: 190000,
  Alimentação: 125000,
  Transporte: 50000,
  "Contas Fixas": 50000,
  Saúde: 45000,
  Lazer: 50000,
  Investimentos: 100000,
  Outros: 30000,
};

export function addMonthsIso(isoDate: string, monthsToAdd: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const index = month - 1 + monthsToAdd;
  const targetYear = year + Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const safeDay = Math.min(day, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

export function maskBrlInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const numeric = Number.parseInt(digits, 10) / 100;
  return numeric.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildMonthlyLedger(
  entries: FinanceEntry[],
  settings: AccumulateSettings,
  selectedYm: string,
): MonthLedgerRow[] {
  const months = new Set<string>();
  for (const entry of entries) {
    if (entry.occurredOn.length >= 7) months.add(entry.occurredOn.slice(0, 7));
  }
  if (selectedYm !== "ALL") months.add(selectedYm);
  const sorted = [...months].sort();
  if (sorted.length === 0) return [];

  const [startYear, startMonth] = sorted[0].split("-").map(Number);
  const [endYear, endMonth] = sorted[sorted.length - 1].split("-").map(Number);
  const allMonths: string[] = [];
  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    allMonths.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    if (allMonths.length >= 1212) break;
  }

  const buckets = new Map<string, FinanceEntry[]>();
  for (const entry of entries) {
    const key = entry.occurredOn.slice(0, 7);
    const bucket = buckets.get(key) ?? [];
    bucket.push(entry);
    buckets.set(key, bucket);
  }
  let running = 0;
  return allMonths.map((ym) => {
    let incomeAll = 0;
    let expenseAll = 0;
    let incomeCount = 0;
    let incomePaid = 0;
    let expensePaid = 0;
    for (const entry of buckets.get(ym) ?? []) {
      if (incomeOf(entry)) {
        incomeAll += entry.amountCents;
        incomeCount += 1;
        if (entry.status === "pago") incomePaid += entry.amountCents;
      } else {
        expenseAll += expenseOf(entry);
        if (entry.status === "pago") expensePaid += expenseOf(entry);
      }
    }
    const incomeEffective = settings.scope === "paid_only" ? incomePaid : incomeAll;
    const expenseEffective = settings.scope === "paid_only" ? expensePaid : expenseAll;
    const netEffective = incomeEffective - expenseEffective;
    const carriedBalance = settings.enabled ? running : 0;
    let accumulatedBalance = carriedBalance;
    if (settings.enabled) {
      accumulatedBalance =
        settings.mode === "positive_only"
          ? carriedBalance + (netEffective > 0 ? netEffective : 0)
          : carriedBalance + netEffective;
      running = accumulatedBalance;
    } else {
      accumulatedBalance = netEffective;
    }
    return {
      ym,
      incomeAll,
      expenseAll,
      incomeCount,
      incomePaid,
      expensePaid,
      incomeEffective,
      expenseEffective,
      netEffective,
      carriedBalance,
      accumulatedBalance,
    };
  });
}
