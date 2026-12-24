"use server"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { DEADLINES } from "@/lib/plan-limits"

const CONFIRMATION_STATUSES = ["aberto", "visita-proposta"]
const CLOSED_STATUSES = ["aguardando_avaliacao", "concluido", "nao_realizado", "cancelado"]

export interface RequesterCancelState {
  /** The requester hasn't yet confirmed they still need the service; asked before the first chat opens. */
  needsConfirmation: boolean
}

async function loadOwnNeed(needId: string) {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return null

  const { data: need } = await supabase
    .from("needs")
    .select("requester_email, status, requester_confirmed_at")
    .eq("id", needId)
    .maybeSingle()

  if (!need || String(need.requester_email || "").toLowerCase() !== user.email.toLowerCase()) return null
  return { supabase, need }
}

export async function getRequesterCancelState(needId: string): Promise<RequesterCancelState> {
  const context = await loadOwnNeed(needId)
  if (!context || CLOSED_STATUSES.includes(context.need.status)) {
    return { needsConfirmation: false }
  }

  return {
    needsConfirmation: CONFIRMATION_STATUSES.includes(context.need.status) && !context.need.requester_confirmed_at,
  }
}

export interface StaleCheckState {
  /** The daily job asked whether the request is still needed and is waiting for an answer. */
  pending: boolean
  closesAt?: string
}

export async function getStaleCheckState(needId: string): Promise<StaleCheckState> {
  const context = await loadOwnNeed(needId)
  if (!context || context.need.status !== "aberto") return { pending: false }

  const { data } = await context.supabase.from("needs").select("stale_check_sent_at").eq("id", needId).maybeSingle()
  if (!data?.stale_check_sent_at) return { pending: false }

  const closesAt = new Date(
    new Date(data.stale_check_sent_at).getTime() + DEADLINES.STALE_NEED_REPLY_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString()
  return { pending: true, closesAt }
}

export async function keepNeedOpen(needId: string): Promise<{ ok: boolean; error?: string }> {
  const context = await loadOwnNeed(needId)
  if (!context) return { ok: false, error: "Pedido não encontrado." }
  if (context.need.status !== "aberto") return { ok: false, error: "Este pedido não está mais aberto." }

  const { error } = await context.supabase
    .from("needs")
    .update({ stale_check_sent_at: null, stale_check_confirmed_at: new Date().toISOString() })
    .eq("id", needId)
    .eq("status", "aberto")

  if (error) {
    console.error("[keepNeedOpen]", error)
    return { ok: false, error: "Não foi possível confirmar. Tente novamente." }
  }
  return { ok: true }
}

export async function confirmServiceStillNeeded(needId: string): Promise<{ ok: boolean; error?: string }> {
  const context = await loadOwnNeed(needId)
  if (!context) return { ok: false, error: "Pedido não encontrado." }
  if (context.need.requester_confirmed_at) return { ok: true }

  const { error } = await context.supabase
    .from("needs")
    .update({ requester_confirmed_at: new Date().toISOString() })
    .eq("id", needId)
    .is("requester_confirmed_at", null)

  if (error) {
    console.error("[confirmServiceStillNeeded]", error)
    return { ok: false, error: "Não foi possível confirmar. Tente novamente." }
  }
  return { ok: true }
}
