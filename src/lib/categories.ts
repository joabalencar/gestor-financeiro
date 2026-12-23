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
  Moradia: "#3268ee",
  Alimentação: "#8b60eb",
  Transporte: "#18b8a6",
  "Contas Fixas": "#475569",
  Saúde: "#e15475",
  Lazer: "#93c5fd",
  Investimentos: "#0d9488",
  Outros: "#faac4b",
};

export function categoriesFor(kind: "income" | "expense"): readonly string[] {
  return kind === "income"
    ? [...INCOME_CATEGORIES, "Meu Porquinho", "Estorno / devolução"]
    : [...EXPENSE_CATEGORIES, "Meu Porquinho"];
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "#64748b";
}
