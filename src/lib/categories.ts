export const INCOME_CATEGORIES = ["Salário", "Renda Extra/Plantão", "Investimentos", "Outros"] as const;

export const EXPENSE_CATEGORIES = [
  "Moradia",
  "Alimentação",
  "Transporte",
  "Contas Fixas",
  "Saúde",
  "Lazer",
  "Investimentos",
  "Outros",
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  Salário: "#047857",
  "Renda Extra/Plantão": "#0f766e",
  Moradia: "#1e3a8a",
  Alimentação: "#2563eb",
  Transporte: "#0e7490",
  "Contas Fixas": "#475569",
  Saúde: "#7c3aed",
  Lazer: "#93c5fd",
  Investimentos: "#0d9488",
  Outros: "#94a3b8",
};

export function categoriesFor(kind: "income" | "expense"): readonly string[] {
  return kind === "income"
    ? [...INCOME_CATEGORIES, "Meu Porquinho", "Estorno / devolução"]
    : [...EXPENSE_CATEGORIES, "Meu Porquinho"];
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "#64748b";
}
