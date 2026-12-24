import { formatCurrency } from "@/lib/pricing"

const LEGACY_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bNovo lance recebido\b/g, "Nova proposta recebida"],
  [/\bum novo lance\b/g, "uma nova proposta"],
  [/\bum lance\b/g, "uma proposta"],
  [/\bUm lance\b/g, "Uma proposta"],
  [/\bseu lance\b/g, "sua proposta"],
  [/\bSeu lance\b/g, "Sua proposta"],
  [/\bo lance\b/g, "a proposta"],
  [/\bO lance\b/g, "A proposta"],
  [/\blances\b/g, "propostas"],
  [/\bLances\b/g, "Propostas"],
  [/\blance\b/g, "proposta"],
  [/\bLance\b/g, "Proposta"],
]

/** Notifications and chat messages stored before the copy fixes still say "lance" and "R$ 120.00". */
export function normalizeLegacyCopy(text: string | null | undefined): string {
  if (!text) return ""
  let result = text.replace(/R\$\s?(\d+(?:\.\d{1,2})?)(?![\d,]|\.\d)/g, (match, value: string) => {
    const amount = Number(value)
    return Number.isFinite(amount) ? formatCurrency(amount) : match
  })
  for (const [pattern, replacement] of LEGACY_REPLACEMENTS) {
    result = result.replace(pattern, replacement)
  }
  return result
}
