export function formatBrazilianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  const national = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits
  if (national.length !== 10 && national.length !== 11) return phone

  const ddd = national.slice(0, 2)
  const rest = national.slice(2)
  const split = rest.length === 9 ? 5 : 4
  return `+55 (${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`
}
