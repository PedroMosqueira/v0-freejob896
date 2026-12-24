export const APP_TIME_ZONE = "America/Sao_Paulo"
const LOCALE = "pt-BR"

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})

const shortDateFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
})

const timeFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

type DateInput = string | number | Date

const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value))

/** dd/mm/aaaa no fuso de Brasília. */
export function formatDate(value: DateInput): string {
  return dateFormatter.format(toDate(value))
}

/** dd/mm no fuso de Brasília. */
export function formatShortDate(value: DateInput): string {
  return shortDateFormatter.format(toDate(value))
}

/** HH:mm (24h) no fuso de Brasília. */
export function formatTime(value: DateInput): string {
  return timeFormatter.format(toDate(value))
}

/** dd/mm/aaaa HH:mm no fuso de Brasília. */
export function formatDateTime(value: DateInput): string {
  return `${formatDate(value)} ${formatTime(value)}`
}

/** Calendar-day key (aaaa-mm-dd) in the app time zone, for "today"/"yesterday" comparisons. */
export function dayKey(value: DateInput): string {
  return dayKeyFormatter.format(toDate(value))
}

/** Horário para hoje, "Ontem", dd/mm neste ano ou dd/mm/aaaa. */
export function formatRelativeDay(value: DateInput, now: Date = new Date()): string {
  const date = toDate(value)
  const key = dayKey(date)
  if (key === dayKey(now)) return formatTime(date)
  if (key === dayKey(new Date(now.getTime() - 86_400_000))) return "Ontem"
  return key.slice(0, 4) === dayKey(now).slice(0, 4) ? formatShortDate(date) : formatDate(date)
}
