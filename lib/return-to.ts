"use client"

const RETURN_TO_KEY = "freejob:return-to"
const MAX_AGE_MS = 60 * 60 * 1000

// Login always lands on the home page (Google, e-mail link), so the page to come back to is kept here.
export function saveReturnTo(path: string) {
  if (!isSafePath(path)) return
  try {
    localStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path, savedAt: Date.now() }))
  } catch {}
}

export function takeReturnTo(): string | null {
  try {
    const raw = localStorage.getItem(RETURN_TO_KEY)
    if (!raw) return null
    localStorage.removeItem(RETURN_TO_KEY)
    const { path, savedAt } = JSON.parse(raw) as { path?: string; savedAt?: number }
    if (!path || !savedAt || Date.now() - savedAt > MAX_AGE_MS || !isSafePath(path)) return null
    return path
  } catch {
    return null
  }
}

function isSafePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\")
}
