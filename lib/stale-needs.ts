import type { SupabaseClient } from "@supabase/supabase-js"
import { DEADLINES } from "@/lib/plan-limits"
import { buildNotificationUrl, sendPushToUser } from "@/lib/push-notifications-server"

const DAY_MS = 24 * 60 * 60 * 1000
const OPEN_PROPOSAL_STATUSES = ["interested", "pending"]
export const STALE_CLOSE_REASON = "Encerrado automaticamente por falta de atividade."

type StaleNeedRow = {
  id: string
  title: string
  requester_email: string
  created_at: string
  stale_check_sent_at: string | null
  stale_check_confirmed_at: string | null
}

type NotificationRow = {
  user_id: string
  title: string
  message: string
  type: string
  is_read: boolean
  related_need_id: string
  created_at: string
  updated_at: string
}

function latest(...dates: (string | null | undefined)[]): number {
  return Math.max(0, ...dates.filter(Boolean).map((date) => new Date(date as string).getTime()))
}

/**
 * Open requests with no activity (new interests, bids or chat messages) for STALE_NEED_IDLE_DAYS get an
 * "Ainda precisa?" check. If nothing happens within STALE_NEED_REPLY_DAYS of that check, the request is
 * closed as cancelled. Any activity or the requester answering "ainda preciso" restarts the clock.
 */
export async function processStaleNeeds(supabase: SupabaseClient) {
  const now = Date.now()
  const nowISO = new Date(now).toISOString()
  const idleCutoff = now - DEADLINES.STALE_NEED_IDLE_DAYS * DAY_MS
  const replyCutoff = now - DEADLINES.STALE_NEED_REPLY_DAYS * DAY_MS

  const { data: candidates, error } = await supabase
    .from("needs")
    .select("id, title, requester_email, created_at, stale_check_sent_at, stale_check_confirmed_at")
    .eq("status", "aberto")
    .lt("created_at", new Date(idleCutoff).toISOString())

  if (error) throw new Error(error.message)
  const needs = (candidates || []) as StaleNeedRow[]
  if (!needs.length) return { warned: 0, closed: 0, resumed: 0 }

  const needIds = needs.map((need) => need.id)
  const [{ data: proposals }, { data: threads }] = await Promise.all([
    supabase.from("need_proposals").select("need_id, professional_email, status, created_at").in("need_id", needIds),
    supabase.from("chat_threads").select("need_id, updated_at").in("need_id", needIds),
  ])

  const lastActivityByNeed = new Map<string, number>()
  const bump = (needId: string, date: string | null) => {
    lastActivityByNeed.set(needId, Math.max(lastActivityByNeed.get(needId) ?? 0, latest(date)))
  }
  for (const proposal of proposals || []) bump(String(proposal.need_id), proposal.created_at)
  for (const thread of threads || []) bump(String(thread.need_id), thread.updated_at)

  const notifications: NotificationRow[] = []
  const pushes: { email: string; title: string; body: string; needId: string }[] = []
  const notify = (email: string, needId: string, type: string, title: string, message: string, push = false) => {
    notifications.push({
      user_id: email,
      title,
      message,
      type,
      is_read: false,
      related_need_id: needId,
      created_at: nowISO,
      updated_at: nowISO,
    })
    if (push) pushes.push({ email, title, body: message, needId })
  }

  let warned = 0
  let closed = 0
  let resumed = 0

  for (const need of needs) {
    const lastActivity = Math.max(
      latest(need.created_at, need.stale_check_confirmed_at),
      lastActivityByNeed.get(need.id) ?? 0,
    )
    const checkSentAt = need.stale_check_sent_at ? new Date(need.stale_check_sent_at).getTime() : null

    if (checkSentAt !== null && lastActivity > checkSentAt) {
      await supabase.from("needs").update({ stale_check_sent_at: null }).eq("id", need.id).eq("status", "aberto")
      resumed++
      continue
    }

    if (checkSentAt !== null && checkSentAt < replyCutoff) {
      const { data: closedRows } = await supabase
        .from("needs")
        .update({ status: "cancelado", cancelled_at: nowISO, cancel_reason: STALE_CLOSE_REASON })
        .eq("id", need.id)
        .eq("status", "aberto")
        .eq("stale_check_sent_at", need.stale_check_sent_at)
        .select("id")
      if (!closedRows?.length) continue
      closed++

      notify(
        need.requester_email,
        need.id,
        "cancellation",
        "Pedido encerrado",
        `"${need.title}" foi encerrado porque ficou ${DEADLINES.STALE_NEED_IDLE_DAYS + DEADLINES.STALE_NEED_REPLY_DAYS} dias sem atividade e não tivemos sua confirmação. Se ainda precisar, publique um novo pedido.`,
        true,
      )
      const professionals = new Set(
        (proposals || [])
          .filter((p) => String(p.need_id) === need.id && OPEN_PROPOSAL_STATUSES.includes(p.status))
          .map((p) => String(p.professional_email).toLowerCase()),
      )
      for (const email of professionals) {
        notify(email, need.id, "cancellation", "Pedido encerrado", `"${need.title}" foi encerrado por falta de atividade.`)
      }
      continue
    }

    if (checkSentAt === null && lastActivity < idleCutoff) {
      const { data: warnedRows } = await supabase
        .from("needs")
        .update({ stale_check_sent_at: nowISO })
        .eq("id", need.id)
        .eq("status", "aberto")
        .is("stale_check_sent_at", null)
        .select("id")
      if (!warnedRows?.length) continue
      warned++

      notify(
        need.requester_email,
        need.id,
        // notifications.type has a CHECK constraint; "cancellation" is the closest allowed value.
        "cancellation",
        "Você ainda precisa deste serviço?",
        `"${need.title}" está há ${DEADLINES.STALE_NEED_IDLE_DAYS} dias sem novidades. Confirme em até ${DEADLINES.STALE_NEED_REPLY_DAYS} dias que ainda precisa, ou o pedido será encerrado.`,
        true,
      )
    }
  }

  if (notifications.length) {
    const { error: notificationError } = await supabase.from("notifications").insert(notifications)
    if (notificationError) console.error("[stale-needs] Failed to create notifications:", notificationError.message)
  }
  await Promise.all(
    pushes.map((push) =>
      sendPushToUser(push.email, {
        title: push.title,
        body: push.body,
        tag: `stale-${push.needId}`,
        data: { url: buildNotificationUrl(push.needId) },
      }).catch(() => undefined),
    ),
  )

  return { warned, closed, resumed }
}
