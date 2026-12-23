import { NextResponse, type NextRequest } from "next/server"
import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { createAdminClient, getSubscriptionPeriod, mapSubscriptionStatus } from "@/lib/stripe-subscription-sync"
import { isPaidSubscriptionStatus } from "@/lib/subscription-status"
import {
  getWithdrawalDeadline,
  isWithdrawalEligible,
  refundSubscriptionPayments,
  WITHDRAWAL_WINDOW_DAYS,
} from "@/lib/subscription-withdrawal"

export const dynamic = "force-dynamic"

const brlFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

async function withdraw({
  admin,
  rowId,
  subscription,
  withdrawalUsed,
}: {
  admin: ReturnType<typeof createAdminClient>
  rowId: string
  subscription: Stripe.Subscription
  withdrawalUsed: boolean
}) {
  if (!isWithdrawalEligible(subscription, withdrawalUsed)) {
    return NextResponse.json(
      {
        error: withdrawalUsed
          ? "O direito de arrependimento já foi usado nesta conta. Você ainda pode cancelar a renovação."
          : `O prazo de ${WITHDRAWAL_WINDOW_DAYS} dias para desistir com reembolso terminou. Você ainda pode cancelar a renovação.`,
      },
      { status: 400 },
    )
  }

  // Claim the withdrawal atomically so concurrent clicks cannot start two refunds.
  const { data: claimed, error: claimError } = await admin
    .from("user_subscriptions")
    .update({
      withdrawal_requested_at: new Date().toISOString(),
      withdrawal_subscription_id: subscription.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", rowId)
    .is("withdrawal_requested_at", null)
    .select("id")
    .maybeSingle()
  if (claimError) throw claimError
  if (!claimed) {
    return NextResponse.json({ error: "Sua desistência já está sendo processada." }, { status: 409 })
  }

  try {
    const refundedCents = await refundSubscriptionPayments(subscription.id)
    if (subscription.status !== "canceled") {
      await stripe.subscriptions.cancel(subscription.id, { prorate: false })
    }

    const { error: saveError } = await admin
      .from("user_subscriptions")
      .update({
        status: "canceled",
        cancel_at_period_end: false,
        withdrawal_refunded_cents: refundedCents,
        updated_at: new Date().toISOString(),
      })
      .eq("id", rowId)
    if (saveError) console.error("[subscriptions/manage] Withdrawal done but DB update failed:", saveError)

    return NextResponse.json({
      message:
        refundedCents > 0
          ? `Assinatura cancelada e reembolso de ${brlFormatter.format(refundedCents / 100)} solicitado. O valor volta para o seu cartão em até 10 dias úteis, conforme o banco.`
          : "Assinatura cancelada. Não havia valor pago para reembolsar.",
      subscription: null,
    })
  } catch (error) {
    // Release the claim so the user can retry; refund idempotency keys prevent paying back twice.
    await admin
      .from("user_subscriptions")
      .update({ withdrawal_requested_at: null, withdrawal_subscription_id: null })
      .eq("id", rowId)
      .is("withdrawal_refunded_cents", null)
    throw error
  }
}

async function loadSubscription() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return { error: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) }

  const admin = createAdminClient()
  const { data: dbUser } = await admin.from("users").select("id").ilike("email", user.email).limit(1).maybeSingle()
  if (!dbUser) return { error: NextResponse.json({ subscription: null }) }

  const { data: row } = await admin
    .from("user_subscriptions")
    .select("id, status, stripe_subscription_id, withdrawal_requested_at, subscription_plans(slug, name)")
    .eq("user_id", dbUser.id)
    .maybeSingle()

  if (!row?.stripe_subscription_id || !isPaidSubscriptionStatus(row.status)) {
    return { error: NextResponse.json({ subscription: null }) }
  }

  const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id)
  return { admin, row, subscription }
}

function describe(subscription: Stripe.Subscription, planName: string | null, withdrawalUsed: boolean) {
  const period = getSubscriptionPeriod(subscription)
  return {
    planName,
    status: mapSubscriptionStatus(subscription.status),
    cancelAtPeriodEnd: subscription.cancel_at_period_end || Boolean(subscription.cancel_at),
    periodEnd: period.end,
    withdrawalEligible: isWithdrawalEligible(subscription, withdrawalUsed),
    withdrawalDeadline: getWithdrawalDeadline(subscription).toISOString(),
  }
}

function planNameOf(row: { subscription_plans: unknown }) {
  const plan = row.subscription_plans as { name?: string } | { name?: string }[] | null
  return (Array.isArray(plan) ? plan[0]?.name : plan?.name) ?? null
}

export async function GET() {
  try {
    const result = await loadSubscription()
    if ("error" in result) return result.error
    return NextResponse.json({
      subscription: describe(result.subscription, planNameOf(result.row), Boolean(result.row.withdrawal_requested_at)),
    })
  } catch (error) {
    console.error("[subscriptions/manage] GET failed:", error)
    return NextResponse.json({ error: "Não foi possível carregar sua assinatura" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const { action } = (await req.json().catch(() => ({}))) as { action?: string }
    if (action !== "cancel" && action !== "resume" && action !== "withdraw") {
      return NextResponse.json({ error: "Ação inválida" }, { status: 400 })
    }

    const result = await loadSubscription()
    if ("error" in result) {
      return NextResponse.json({ error: "Você não tem uma assinatura ativa" }, { status: 400 })
    }
    const { admin, row, subscription } = result
    const withdrawalUsed = Boolean(row.withdrawal_requested_at)
    const current = describe(subscription, planNameOf(row), withdrawalUsed)

    if (action === "withdraw") {
      return withdraw({ admin, rowId: row.id, subscription, withdrawalUsed })
    }

    if (action === "resume") {
      const updated = await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: false })
      await admin
        .from("user_subscriptions")
        .update({ cancel_at_period_end: false, updated_at: new Date().toISOString() })
        .eq("id", row.id)
      return NextResponse.json({
        message: "Assinatura reativada. A renovação mensal continua normalmente.",
        subscription: describe(updated, current.planName, withdrawalUsed),
      })
    }

    // Like Netflix/Vercel: cancellation only stops renewal; access lasts until the paid period ends.
    const updated = await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true })
    await admin
      .from("user_subscriptions")
      .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq("id", row.id)
    return NextResponse.json({
      message: "Renovação cancelada. Você continua com o plano até o fim do período já pago.",
      subscription: describe(updated, current.planName, withdrawalUsed),
    })
  } catch (error) {
    console.error("[subscriptions/manage] POST failed:", error)
    return NextResponse.json({ error: "Não foi possível atualizar sua assinatura. Tente novamente." }, { status: 500 })
  }
}
