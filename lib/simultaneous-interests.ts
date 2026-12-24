import { createAdminClient } from "./stripe-subscription-sync"
import { PLAN_FEATURES, type SubscriptionPlan } from "./subscription-manager"
import { PAID_SUBSCRIPTION_STATUSES, isSubscriptionExpired } from "./subscription-status"

/** How long a slot stays occupied after the professional cancels on their own. */
export const PROFESSIONAL_CANCEL_HOLD_MS = 2 * 60 * 60 * 1000

export interface ActiveInterestsSummary {
  /** Services occupying a slot right now (active + held after cancelling). */
  count: number
  /** Of those, how many are only held by the 2h post-cancellation rule. */
  heldCount: number
  /** ISO time when the earliest held slot is released, if any. */
  nextReleaseAt: string | null
  /** Requests currently occupying one of those slots. */
  occupiedNeedIds: string[]
}

// The professional ended it: the slot stays held for 2h so cancelling a
// service arranged over chat cannot be used to take on unlimited work.
const PROFESSIONAL_CANCELLED_STATUSES = new Set([
  "declined_by_professional",
  "declined_by_provider",
  "cancelled_by_provider",
  "cancelled",
])

// The requester ended it or the work is done: released immediately.
const RELEASED_STATUSES = new Set(["declined_by_requester", "cancelled_by_requester", "completed"])

const ACCEPTED_STATUSES = new Set(["accepted_by_requester", "accepted_by_provider", "accepted_by_professional"])

const OPEN_NEED_STATUSES = new Set(["aberto"])
// "aguardando_avaliacao" is deliberately absent: once the professional marks the
// job done, the slot is released while the requester reviews it.
const IN_PROGRESS_NEED_STATUSES = new Set(["aceito", "em_andamento"])
const REQUESTER_CANCELLED_NEED_STATUSES = new Set(["cancelado"])

/**
 * When the requester cancels after opening the chat with a professional, that professional only gets the slot
 * back once 2h have passed since their own interest, so asking the requester to cancel is never a faster way
 * to free a slot. If the requester never opened that chat, the slot is released right away.
 */
export const REQUESTER_CANCEL_SLOT_HOLD_MS = 2 * 60 * 60 * 1000

type SlotState = { kind: "free" } | { kind: "active" } | { kind: "held"; until: number }

interface ProposalRow {
  need_id: string | null
  status: string | null
  created_at: string | null
  cancelled_at: string | null
  reconfirm_requested_at: string | null
}

function heldUntil(from: string | null, holdMs: number, now: number): SlotState {
  const start = from ? Date.parse(from) : Number.NaN
  // Rows without a timestamp predate the rule; treat them as released.
  if (Number.isNaN(start)) return { kind: "free" }
  const until = start + holdMs
  return until > now ? { kind: "held", until } : { kind: "free" }
}

/** Requests whose chat with this professional the requester has opened, among the given ones. */
async function loadRequesterViewedNeedIds(
  supabase: ReturnType<typeof createAdminClient>,
  professionalEmail: string,
  needIds: string[],
): Promise<Set<string>> {
  if (!needIds.length) return new Set()
  const { data, error } = await supabase
    .from("chat_threads")
    .select("need_id")
    .in("need_id", needIds)
    .ilike("professional_email", professionalEmail)
    .not("last_read_by_requester", "is", null)
  if (error) throw new Error(`Failed to load chat threads: ${error.message}`)
  return new Set((data || []).map((row) => String(row.need_id)))
}

/** Requests, among the given ones, where the requester had accepted a professional. */
async function loadNeedIdsWithAcceptedProfessional(
  supabase: ReturnType<typeof createAdminClient>,
  needIds: string[],
): Promise<Set<string>> {
  if (!needIds.length) return new Set()
  const { data, error } = await supabase
    .from("need_proposals")
    .select("need_id")
    .in("need_id", needIds)
    .in("status", [...ACCEPTED_STATUSES])
  if (error) throw new Error(`Failed to load accepted proposals: ${error.message}`)
  return new Set((data || []).map((row) => String(row.need_id)))
}

interface RequesterCancelContext {
  requesterViewedChat: boolean
  someoneWasAccepted: boolean
}

function slotStateFor(
  proposal: ProposalRow,
  needStatus: string | undefined,
  now: number,
  cancelContext: RequesterCancelContext,
): SlotState {
  const status = String(proposal.status ?? "")

  if (!needStatus) return { kind: "free" }

  if (PROFESSIONAL_CANCELLED_STATUSES.has(status)) {
    return heldUntil(proposal.cancelled_at, PROFESSIONAL_CANCEL_HOLD_MS, now)
  }

  // The request reopened after another professional cancelled; it only counts again once this one confirms.
  if (proposal.reconfirm_requested_at) return { kind: "free" }
  if (RELEASED_STATUSES.has(status)) return { kind: "free" }

  if (REQUESTER_CANCELLED_NEED_STATUSES.has(needStatus)) {
    // They never talked, so the professional couldn't have asked for the cancellation.
    if (!cancelContext.requesterViewedChat) return { kind: "free" }
    // Another professional had been chosen, so this slot was already released at acceptance.
    if (cancelContext.someoneWasAccepted && !ACCEPTED_STATUSES.has(status)) return { kind: "free" }
    return heldUntil(proposal.created_at, REQUESTER_CANCEL_SLOT_HOLD_MS, now)
  }
  if (OPEN_NEED_STATUSES.has(needStatus)) return { kind: "active" }
  // Once a request is in progress only the chosen professional keeps the slot.
  if (IN_PROGRESS_NEED_STATUSES.has(needStatus) && ACCEPTED_STATUSES.has(status)) return { kind: "active" }
  return { kind: "free" }
}

interface NeedSlot {
  needId: string
  title: string
  needStatus: string | undefined
  state: SlotState
  proposals: ProposalRow[]
  cancelContext: RequesterCancelContext
}

/**
 * Resolves the slot state of every request this professional engaged with. Uses the service role because RLS
 * on needs would hide rows; always scoped to one professional. Throws on database errors so callers never
 * treat a failure as "0 active".
 */
async function loadNeedSlots(email: string, now: number): Promise<NeedSlot[]> {
  if (!email) return []

  const supabase = createAdminClient()

  const { data: proposals, error } = await supabase
    .from("need_proposals")
    .select("need_id, status, created_at, cancelled_at, reconfirm_requested_at")
    .ilike("professional_email", email)

  if (error) throw new Error(`Failed to load proposals: ${error.message}`)
  if (!proposals?.length) return []

  const needIds = [...new Set(proposals.map((p) => p.need_id).filter((id): id is string => Boolean(id)))]
  if (!needIds.length) return []

  const { data: needs, error: needsError } = await supabase
    .from("needs")
    .select("id, status, title")
    .in("id", needIds)
  if (needsError) throw new Error(`Failed to load needs: ${needsError.message}`)

  const needById = new Map((needs || []).map((n) => [String(n.id), n]))
  const cancelledNeedIds = needIds.filter((id) =>
    REQUESTER_CANCELLED_NEED_STATUSES.has(String(needById.get(id)?.status ?? "")),
  )
  const [viewedCancelledNeedIds, acceptedCancelledNeedIds] = await Promise.all([
    loadRequesterViewedNeedIds(supabase, email, cancelledNeedIds),
    loadNeedIdsWithAcceptedProfessional(supabase, cancelledNeedIds),
  ])

  const slotByNeed = new Map<string, NeedSlot>()

  for (const proposal of proposals as ProposalRow[]) {
    if (!proposal.need_id) continue
    const needId = String(proposal.need_id)
    const need = needById.get(needId)
    const needStatus = need ? String(need.status) : undefined
    const cancelContext = {
      requesterViewedChat: viewedCancelledNeedIds.has(needId),
      someoneWasAccepted: acceptedCancelledNeedIds.has(needId),
    }
    const slot = slotByNeed.get(needId) ?? {
      needId,
      title: String(need?.title ?? "Pedido"),
      needStatus,
      state: { kind: "free" } as SlotState,
      proposals: [],
      cancelContext,
    }
    slot.proposals.push(proposal)
    slotByNeed.set(needId, slot)

    const next = slotStateFor(proposal, needStatus, now, cancelContext)
    const current = slot.state
    // Interest, visit and bid proposals on the same request share one slot; the strongest state wins.
    if (current.kind === "active" || next.kind === "free") continue
    if (next.kind === "active" || current.kind === "free") {
      slot.state = next
      continue
    }
    slot.state = { kind: "held", until: Math.max(current.until, next.until) }
  }

  return [...slotByNeed.values()]
}

/** Counts slots per service (need), not per proposal. */
export async function getActiveInterestsSummary(professionalEmail: string): Promise<ActiveInterestsSummary> {
  const email = professionalEmail.trim().toLowerCase()
  const slots = await loadNeedSlots(email, Date.now())

  let count = 0
  let heldCount = 0
  let nextRelease: number | null = null
  const occupiedNeedIds: string[] = []

  for (const { needId, state } of slots) {
    if (state.kind === "free") continue
    count++
    occupiedNeedIds.push(needId)
    if (state.kind === "held") {
      heldCount++
      nextRelease = nextRelease === null ? state.until : Math.min(nextRelease, state.until)
    }
  }

  return {
    count,
    heldCount,
    nextReleaseAt: nextRelease === null ? null : new Date(nextRelease).toISOString(),
    occupiedNeedIds,
  }
}

export type InterestStatementKind = "active" | "held" | "released"

export interface InterestStatementEntry {
  needId: string
  title: string
  kind: InterestStatementKind
  /** Plain-language explanation of why the slot is in this state. */
  reason: string
  /** Most recent activity on this request (interest sent or cancellation). */
  at: string | null
  /** When a held slot is released. */
  releaseAt: string | null
}

const COMPLETED_NEED_STATUSES = new Set(["concluido", "completed"])
const STATEMENT_LIMIT = 30

function latestActivity(proposals: ProposalRow[]): string | null {
  let latest: number | null = null
  for (const p of proposals) {
    for (const value of [p.created_at, p.cancelled_at, p.reconfirm_requested_at]) {
      const time = value ? Date.parse(value) : Number.NaN
      if (!Number.isNaN(time) && (latest === null || time > latest)) latest = time
    }
  }
  return latest === null ? null : new Date(latest).toISOString()
}

function describeSlot(slot: NeedSlot): Omit<InterestStatementEntry, "needId" | "title" | "at"> {
  const { state, needStatus, proposals, cancelContext } = slot
  const statuses = new Set(proposals.map((p) => String(p.status ?? "")))
  const wasAccepted = [...statuses].some((s) => ACCEPTED_STATUSES.has(s))
  const professionalCancelled = [...statuses].some((s) => PROFESSIONAL_CANCELLED_STATUSES.has(s))

  if (state.kind === "active") {
    return {
      kind: "active",
      reason:
        needStatus && OPEN_NEED_STATUSES.has(needStatus)
          ? "Interesse enviado. Ocupa a vaga enquanto o cliente decide."
          : "Você foi escolhido. Ocupa a vaga até concluir o serviço.",
      releaseAt: null,
    }
  }

  if (state.kind === "held") {
    const releaseAt = new Date(state.until).toISOString()
    return {
      kind: "held",
      reason:
        needStatus && REQUESTER_CANCELLED_NEED_STATUSES.has(needStatus) && !professionalCancelled
          ? "O cliente cancelou o pedido depois de abrir o chat. A vaga volta 2h após seu interesse."
          : "Você cancelou. A vaga fica retida por 2h.",
      releaseAt,
    }
  }

  const released = (reason: string) => ({ kind: "released" as const, reason, releaseAt: null })

  if (statuses.has("completed") || (wasAccepted && needStatus && COMPLETED_NEED_STATUSES.has(needStatus))) {
    return released("Serviço concluído. Vaga liberada.")
  }
  if (wasAccepted && needStatus === "aguardando_avaliacao") {
    return released("Você marcou o serviço como feito. Vaga liberada enquanto o cliente avalia.")
  }
  if (professionalCancelled) return released("Você cancelou. A vaga foi liberada depois de 2h.")
  if (statuses.has("cancelled_by_requester")) return released("O cliente cancelou a execução com você. Vaga liberada na hora.")
  if (proposals.some((p) => p.reconfirm_requested_at) && needStatus && OPEN_NEED_STATUSES.has(needStatus)) {
    return released("Pedido reaberto. Reconfirme seu interesse para voltar a concorrer.")
  }
  if (statuses.has("declined_by_requester")) return released("O cliente recusou sua proposta. Vaga liberada.")
  if (needStatus && REQUESTER_CANCELLED_NEED_STATUSES.has(needStatus)) {
    if (cancelContext.someoneWasAccepted && !wasAccepted) {
      return released("O cliente escolheu outro profissional. Vaga liberada.")
    }
    return released(
      cancelContext.requesterViewedChat
        ? "O cliente cancelou o pedido. A vaga foi liberada 2h após seu interesse."
        : "O cliente cancelou o pedido antes de abrir o chat. Vaga liberada na hora.",
    )
  }
  if (needStatus && !OPEN_NEED_STATUSES.has(needStatus) && !wasAccepted) {
    return released("O cliente escolheu outro profissional. Vaga liberada.")
  }
  if (!needStatus) return released("O pedido foi removido. Vaga liberada.")
  return released("Vaga liberada.")
}

/** What happened to each slot, occupied ones first, then the most recent releases. */
export async function getInterestStatement(professionalEmail: string): Promise<InterestStatementEntry[]> {
  const email = professionalEmail.trim().toLowerCase()
  const slots = await loadNeedSlots(email, Date.now())
  const rank: Record<InterestStatementKind, number> = { active: 0, held: 1, released: 2 }

  return slots
    .map((slot) => ({ needId: slot.needId, title: slot.title, at: latestActivity(slot.proposals), ...describeSlot(slot) }))
    .sort((a, b) => rank[a.kind] - rank[b.kind] || (b.at ?? "").localeCompare(a.at ?? ""))
    .slice(0, STATEMENT_LIMIT)
}

export async function getActiveInterestsCount(professionalEmail: string): Promise<number> {
  const summary = await getActiveInterestsSummary(professionalEmail)
  return summary.count
}

function formatReleaseTime(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso))
}

/**
 * Check if professional can send a new interest based on their plan
 */
export async function canSendInterest(
  professionalEmail: string,
  userPlan: SubscriptionPlan,
): Promise<{ allowed: boolean; reason?: string; currentCount?: number; limit?: number }> {
  const planLimits = PLAN_FEATURES[userPlan]?.limits

  if (!planLimits) {
    return { allowed: false, reason: "Plano não encontrado" }
  }

  const simultaneousLimit = planLimits.simultaneous_interests
  const summary = await getActiveInterestsSummary(professionalEmail)

  if (simultaneousLimit === -1) {
    return { allowed: true, currentCount: summary.count, limit: -1 }
  }

  if (summary.count >= simultaneousLimit) {
    const holdNote = summary.nextReleaseAt
      ? ` Serviços que você cancelou continuam ocupando a vaga por 2h; a próxima vaga libera às ${formatReleaseTime(summary.nextReleaseAt)}.`
      : " Conclua um serviço ou aguarde o cliente encerrar um pedido para liberar uma vaga."
    return {
      allowed: false,
      reason: `Você atingiu o limite de ${simultaneousLimit} serviços simultâneos.${holdNote}`,
      currentCount: summary.count,
      limit: simultaneousLimit,
    }
  }

  return { allowed: true, currentCount: summary.count, limit: simultaneousLimit }
}

async function resolveSimultaneousLimit(professionalEmail: string, authUserId?: string): Promise<number> {
  const supabase = createAdminClient()
  const { data: users } = await supabase.from("users").select("id").ilike("email", professionalEmail).limit(5)
  const userIds = [...new Set([...(users || []).map((u) => String(u.id)), authUserId].filter(Boolean))] as string[]

  let planSlug = "free"
  if (userIds.length) {
    const { data: subscriptions } = await supabase
      .from("user_subscriptions")
      .select("plan_id, current_period_end")
      .in("user_id", userIds)
      .in("status", [...PAID_SUBSCRIPTION_STATUSES])
      .order("created_at", { ascending: false })
      .limit(1)
    const subscription = subscriptions?.[0]
    if (subscription && !isSubscriptionExpired(subscription.current_period_end)) {
      const { data: plan } = await supabase
        .from("subscription_plans")
        .select("slug")
        .eq("id", subscription.plan_id)
        .maybeSingle()
      planSlug = plan?.slug?.trim().toLowerCase() || "free"
    }
  }

  // Same defaults as canUserExpressInterest so every entry point enforces one limit.
  if (planSlug === "free") return PLAN_FEATURES.free?.limits?.simultaneous_interests ?? 1
  return PLAN_FEATURES[planSlug as SubscriptionPlan]?.limits?.simultaneous_interests ?? 8
}

/**
 * Server-side guard for every way a professional can take on a request (bid, visit, direct acceptance),
 * so slots held for 2h after cancelling can't be bypassed by skipping the interest flow.
 * Acting again on a request that already occupies a slot never needs a new one.
 */
export async function assertSlotAvailableForNeed(params: {
  professionalEmail: string
  needId: string
  authUserId?: string
}): Promise<void> {
  const email = params.professionalEmail.trim().toLowerCase()
  const summary = await getActiveInterestsSummary(email)
  if (summary.occupiedNeedIds.includes(String(params.needId))) return

  const limit = await resolveSimultaneousLimit(email, params.authUserId)
  if (limit === -1 || summary.count < limit) return

  const holdNote = summary.nextReleaseAt
    ? ` Serviços que você cancelou continuam ocupando a vaga por 2h; a próxima vaga libera às ${formatReleaseTime(summary.nextReleaseAt)}.`
    : " Conclua um serviço ou aguarde o cliente encerrar um pedido para liberar uma vaga."
  throw new Error(`Você atingiu o limite de ${limit} serviços simultâneos.${holdNote}`)
}
