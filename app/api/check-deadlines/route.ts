import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { NextResponse, type NextRequest } from "next/server"
import { DEADLINES } from "@/lib/plan-limits"
import { processStaleNeeds } from "@/lib/stale-needs"

const ACCEPTED_PROPOSAL_STATUSES = ["accepted_by_requester", "accepted_by_professional"]

// Called daily by Vercel Cron (see vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
// Unanswered interests and bids stay valid and the professional decides whether to withdraw
// (see lib/withdraw-policy.ts); only requests idle as a whole are closed (see lib/stale-needs.ts).
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 })
  }

  // The cron has no user session, so a cookie-based client would be blocked by RLS.
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const autoConfirmed = await autoConfirmCompletedJobs(supabase)
    const staleNeeds = await processStaleNeeds(supabase)
    return NextResponse.json({ success: true, processed: { autoConfirmed, staleNeeds } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 })
  }
}

// Jobs the professional marked as done and the requester left unanswered are closed as
// "concluido" without creating a rating, so they never count towards the professional's
// score. The requester can still rate afterwards.
async function autoConfirmCompletedJobs(supabase: SupabaseClient): Promise<number> {
  const now = new Date().toISOString()
  const cutoff = new Date(Date.now() - DEADLINES.AUTO_CONFIRM_HOURS * 60 * 60 * 1000).toISOString()

  // Guarding on status makes the update a no-op if the requester rated or reported in the meantime.
  const { data: closedNeeds, error } = await supabase
    .from("needs")
    .update({ status: "concluido" })
    .eq("status", "aguardando_avaliacao")
    .lt("completed_by_professional_at", cutoff)
    .select("id, title, requester_email")

  if (error) throw new Error(error.message)
  if (!closedNeeds?.length) return 0

  const { data: acceptedProposals } = await supabase
    .from("need_proposals")
    .select("need_id, professional_email")
    .in(
      "need_id",
      closedNeeds.map((need) => need.id),
    )
    .in("status", ACCEPTED_PROPOSAL_STATUSES)

  const professionalByNeed = new Map(
    (acceptedProposals || []).map((proposal) => [String(proposal.need_id), String(proposal.professional_email)]),
  )

  const notifications = closedNeeds.flatMap((need) => {
    const base = { type: "completion", is_read: false, related_need_id: need.id, created_at: now, updated_at: now }
    const rows = [
      {
        ...base,
        user_id: need.requester_email,
        title: "Serviço concluído automaticamente",
        message: `"${need.title}" foi encerrado como concluído porque não houve resposta em ${DEADLINES.AUTO_CONFIRM_HOURS}h. Você ainda pode avaliar o profissional.`,
      },
    ]
    const professionalEmail = professionalByNeed.get(String(need.id))
    if (professionalEmail) {
      rows.push({
        ...base,
        user_id: professionalEmail,
        title: "Serviço confirmado automaticamente",
        message: `"${need.title}" foi confirmado como concluído. Sem avaliação do cliente, sua nota não muda.`,
      })
    }
    return rows
  })

  const { error: notificationError } = await supabase.from("notifications").insert(notifications)
  if (notificationError) {
    console.error("[check-deadlines] Failed to create notifications:", notificationError.message)
  }

  return closedNeeds.length
}
