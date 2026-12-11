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
  Salário: "#10b981",
  "Renda Extra/Plantão": "#059669",
  Moradia: "#4f46e5",
  Alimentação: "#f59e0b",
  Transporte: "#06b6d4",
  "Contas Fixas": "#8b5cf6",
  Saúde: "#ec4899",
  Lazer: "#14b8a6",
  Investimentos: "#6366f1",
  Outros: "#64748b",
};

export function categoriesFor(kind: "income" | "expense"): readonly string[] {
  return kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "#64748b";
}
