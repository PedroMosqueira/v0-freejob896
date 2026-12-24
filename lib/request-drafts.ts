"use client"

// Unsent request drafts stay on this device only, so a reload or a trip back home does not lose what was typed.
export const CHAT_DRAFT_KEY = "freejob:chat-draft"
export const FORM_DRAFT_KEY = "freejob:form-draft"

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export function loadDraft<T>(key: string): T | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T }
    if (!parsed?.savedAt || !parsed.data || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(key)
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

export function saveDraft<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }))
  } catch {}
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {}
}
