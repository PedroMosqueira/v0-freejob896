import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"

// CDC art. 49: online purchases can be withdrawn within 7 days with a full refund.
export const WITHDRAWAL_WINDOW_DAYS = 7
const WITHDRAWAL_WINDOW_MS = WITHDRAWAL_WINDOW_DAYS * 24 * 60 * 60 * 1000

const WITHDRAWABLE_STATUSES: Stripe.Subscription.Status[] = ["active", "trialing", "past_due", "incomplete"]

export function getWithdrawalDeadline(subscription: Pick<Stripe.Subscription, "start_date">): Date {
  return new Date(subscription.start_date * 1000 + WITHDRAWAL_WINDOW_MS)
}

/** Only the first contract qualifies: once a user has withdrawn, later subscriptions are not refundable. */
export function isWithdrawalEligible(
  subscription: Pick<Stripe.Subscription, "start_date" | "status">,
  withdrawalAlreadyUsed: boolean,
  now = new Date(),
): boolean {
  if (withdrawalAlreadyUsed) return false
  if (!WITHDRAWABLE_STATUSES.includes(subscription.status)) return false
  return now.getTime() < getWithdrawalDeadline(subscription).getTime()
}

function isAlreadyRefundedError(error: unknown) {
  const code = (error as { code?: string })?.code
  return code === "charge_already_refunded"
}

/**
 * Fully refunds every paid invoice of the subscription and returns the refunded amount in cents.
 * Idempotency keys are per payment, so retrying after a partial failure never refunds twice.
 */
export async function refundSubscriptionPayments(subscriptionId: string): Promise<number> {
  const invoices = await stripe.invoices.list({ subscription: subscriptionId, status: "paid", limit: 20 })
  let refundedCents = 0

  for (const invoice of invoices.data) {
    if (!invoice.id || invoice.amount_paid <= 0) continue
    const payments = await stripe.invoicePayments.list({ invoice: invoice.id, status: "paid", limit: 10 })

    for (const invoicePayment of payments.data) {
      const { payment_intent: paymentIntent, charge } = invoicePayment.payment
      const paymentIntentId = typeof paymentIntent === "string" ? paymentIntent : paymentIntent?.id
      const chargeId = typeof charge === "string" ? charge : charge?.id
      const target = paymentIntentId ? { payment_intent: paymentIntentId } : chargeId ? { charge: chargeId } : null
      if (!target) continue

      try {
        const refund = await stripe.refunds.create(
          {
            ...target,
            reason: "requested_by_customer",
            metadata: { kind: "cdc_withdrawal", subscription_id: subscriptionId, invoice_id: invoice.id },
          },
          { idempotencyKey: `cdc-withdrawal-${paymentIntentId ?? chargeId}` },
        )
        refundedCents += refund.amount
      } catch (error) {
        if (!isAlreadyRefundedError(error)) throw error
        refundedCents += invoicePayment.amount_paid ?? 0
      }
    }
  }

  return refundedCents
}
