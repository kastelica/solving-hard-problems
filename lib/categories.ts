/** Shared presentation and write normalization. Existing rows need no destructive rewrite. */
export const CATEGORIES = ["Economy", "Education", "Environment", "Food Security", "Governance", "Health", "Housing", "Infrastructure", "Mental Health", "Society"];

export function categoryName(value: unknown): string {
  const clean = String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!clean) return "Society";
  const key = clean.toLowerCase().replace(/[-_]/g, " ");
  if (["healthcare", "health care", "public health"].includes(key)) return "Health";
  if (["community", "local community"].includes(key)) return "Society";
  return CATEGORIES.find(name => name.toLowerCase() === key)
    ?? key.replace(/\b\p{L}/gu, letter => letter.toUpperCase());
}

export function categoryOptions(values: unknown[]) {
  return [...new Set(values.filter(value => String(value ?? "").trim()).map(categoryName))].sort((a, b) => a.localeCompare(b));
}

export function sameCategory(a: unknown, b: unknown) { return categoryName(a) === categoryName(b); }
