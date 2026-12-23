export const SERVICE_CATEGORIES = [
  "Encanador",
  "Eletricista",
  "Pedreiro",
  "Pintor",
  "Montador de Móveis",
  "Marceneiro",
  "Serralheiro",
  "Limpeza",
  "Jardinagem",
  "Diarista",
  "Dedetização",
  "Ar Condicionado",
  "Vidraceiro",
  "Chaveiro",
  "Mudanças",
  "Técnico de Informática",
  "Cabeleireiro",
  "Manicure",
  "Costureira",
  "Professor Particular",
  "Outros",
] as const

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number]

const CATEGORY_SET = new Set<string>(SERVICE_CATEGORIES)

/** Keeps only known categories, deduplicated, in the official order. Returns null for non-array input. */
export function parseServiceCategories(value: unknown): ServiceCategory[] | null {
  if (!Array.isArray(value)) return null
  const picked = new Set(value.filter((item): item is string => typeof item === "string" && CATEGORY_SET.has(item)))
  return SERVICE_CATEGORIES.filter((category) => picked.has(category))
}
