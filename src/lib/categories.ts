export const INCOME_CATEGORIES = ["Salário", "Freelance", "Rendimentos", "Reembolso", "Outros"] as const;

export const EXPENSE_CATEGORIES = [
  "Moradia",
  "Alimentação",
  "Transporte",
  "Contas",
  "Saúde",
  "Educação",
  "Lazer",
  "Assinaturas",
  "Outros",
] as const;

export function categoriesFor(kind: "income" | "expense"): readonly string[] {
  return kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}
