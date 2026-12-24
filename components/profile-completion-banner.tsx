"use client"

import { useState } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Circle, CheckCircle2, X } from "lucide-react"
import { getUserProfile } from "@/lib/user-profile"

const DISMISS_KEY = "freejob:profile-banner-dismissed-at"
const DISMISS_FOR_MS = 3 * 24 * 60 * 60 * 1000

function wasDismissedRecently() {
  if (typeof window === "undefined") return false
  try {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY))
    return Number.isFinite(dismissedAt) && Date.now() - dismissedAt < DISMISS_FOR_MS
  } catch {
    return false
  }
}

export function ProfileCompletionBanner({ email }: { email: string }) {
  const [dismissed, setDismissed] = useState(wasDismissedRecently)
  const { data: profile } = useSWR(dismissed ? null : ["profile-completion", email], () => getUserProfile(email), {
    revalidateOnFocus: true,
  })

  if (dismissed || !profile?.isProfessional) return null

  const items = [
    { label: "Nome", done: !!profile.fullName?.trim() },
    { label: "Foto", done: !!(profile.photoUrl || profile.profileImageUrl) },
    { label: "Cidade", done: !!profile.city?.trim() },
    { label: "Sobre você", done: !!profile.bio?.trim() },
    { label: "Habilidades", done: (profile.skills?.length ?? 0) > 0 },
  ]
  const missing = items.filter((item) => !item.done).length
  if (missing === 0) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {}
    setDismissed(true)
  }

  return (
    <aside
      aria-labelledby="profile-completion-title"
      className="mb-6 flex flex-col gap-3 rounded-lg border border-blue-200 bg-white p-4 shadow-sm dark:border-blue-900 dark:bg-gray-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="profile-completion-title" className="text-base font-semibold text-gray-900 dark:text-white">
            Complete seu perfil para receber mais pedidos
          </h2>
          <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            Clientes escolhem quem mostra nome, foto e o que faz.{" "}
            {missing === 1 ? "Falta 1 item." : `Faltam ${missing} itens.`}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar aviso por 3 dias"
          className="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-gray-800 dark:hover:text-gray-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {items.map((item) => (
          <li
            key={item.label}
            className={`flex items-center gap-1.5 text-sm ${
              item.done ? "text-gray-500 line-through dark:text-gray-400" : "text-gray-900 dark:text-gray-100"
            }`}
          >
            {item.done ? (
              <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4 text-blue-600" aria-hidden="true" />
            )}
            <span>
              {item.label}
              <span className="sr-only">{item.done ? " (preenchido)" : " (pendente)"}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link
        href="/profile"
        className="w-fit rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        Completar perfil
      </Link>
    </aside>
  )
}
