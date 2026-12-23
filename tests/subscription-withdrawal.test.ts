import { beforeEach, describe, expect, it, vi } from "vitest"

const invoicesList = vi.fn()
const invoicePaymentsList = vi.fn()
const refundsCreate = vi.fn()

vi.mock("@/lib/stripe", () => ({
  stripe: {
    invoices: { list: (...args: unknown[]) => invoicesList(...args) },
    invoicePayments: { list: (...args: unknown[]) => invoicePaymentsList(...args) },
    refunds: { create: (...args: unknown[]) => refundsCreate(...args) },
  },
}))

const DAY = 24 * 60 * 60
const now = new Date("2026-12-20T12:00:00Z")
const startedDaysAgo = (days: number) => Math.floor(now.getTime() / 1000) - days * DAY

describe("direito de arrependimento", () => {
  beforeEach(() => {
    invoicesList.mockReset()
    invoicePaymentsList.mockReset()
    refundsCreate.mockReset()
  })

  it("permite desistir dentro de 7 dias da contratação", async () => {
    const { isWithdrawalEligible } = await import("@/lib/subscription-withdrawal")
    expect(isWithdrawalEligible({ start_date: startedDaysAgo(6), status: "active" }, false, now)).toBe(true)
  })

  it("recusa depois de 7 dias", async () => {
    const { isWithdrawalEligible } = await import("@/lib/subscription-withdrawal")
    expect(isWithdrawalEligible({ start_date: startedDaysAgo(8), status: "active" }, false, now)).toBe(false)
  })

  it("só vale uma vez por conta", async () => {
    const { isWithdrawalEligible } = await import("@/lib/subscription-withdrawal")
    expect(isWithdrawalEligible({ start_date: startedDaysAgo(1), status: "active" }, true, now)).toBe(false)
  })

  it("recusa assinatura já cancelada", async () => {
    const { isWithdrawalEligible } = await import("@/lib/subscription-withdrawal")
    expect(isWithdrawalEligible({ start_date: startedDaysAgo(1), status: "canceled" }, false, now)).toBe(false)
  })

  it("reembolsa o valor integral das faturas pagas com chave de idempotência", async () => {
    invoicesList.mockResolvedValue({ data: [{ id: "in_1", amount_paid: 2990 }] })
    invoicePaymentsList.mockResolvedValue({
      data: [{ amount_paid: 2990, payment: { type: "payment_intent", payment_intent: "pi_1" } }],
    })
    refundsCreate.mockResolvedValue({ amount: 2990 })

    const { refundSubscriptionPayments } = await import("@/lib/subscription-withdrawal")
    await expect(refundSubscriptionPayments("sub_1")).resolves.toBe(2990)
    expect(refundsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: "pi_1", reason: "requested_by_customer" }),
      { idempotencyKey: "cdc-withdrawal-pi_1" },
    )
  })

  it("não falha se o pagamento já tinha sido reembolsado", async () => {
    invoicesList.mockResolvedValue({ data: [{ id: "in_1", amount_paid: 2990 }] })
    invoicePaymentsList.mockResolvedValue({
      data: [{ amount_paid: 2990, payment: { type: "payment_intent", payment_intent: "pi_1" } }],
    })
    refundsCreate.mockRejectedValue(Object.assign(new Error("already"), { code: "charge_already_refunded" }))

    const { refundSubscriptionPayments } = await import("@/lib/subscription-withdrawal")
    await expect(refundSubscriptionPayments("sub_1")).resolves.toBe(2990)
  })

  it("ignora faturas sem valor pago", async () => {
    invoicesList.mockResolvedValue({ data: [{ id: "in_0", amount_paid: 0 }] })

    const { refundSubscriptionPayments } = await import("@/lib/subscription-withdrawal")
    await expect(refundSubscriptionPayments("sub_1")).resolves.toBe(0)
    expect(refundsCreate).not.toHaveBeenCalled()
  })
})
