"use client"

import { formatTime } from "@/lib/format-date"

import useSWR from "swr"
import { useAuth } from "@/hooks/use-auth"
import { PLAN_FEATURES } from "@/lib/subscription-manager"
import { ACTIVE_INTERESTS_KEY, fetchActiveInterests } from "@/lib/active-interests-client"
import { useState } from "react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { InterestsStatement } from "@/components/interests-statement"

export function InterestsCounter({ compact = false }: { compact?: boolean }) {
  const { email, subscriptionPlan } = useAuth()
  const [isStatementOpen, setIsStatementOpen] = useState(false)
  const isPaidPlan = subscriptionPlan === "simples" || subscriptionPlan === "agencia"

  const { data } = useSWR(email && isPaidPlan ? ACTIVE_INTERESTS_KEY : null, fetchActiveInterests, {
    refreshInterval: 30000,
    revalidateOnFocus: true,
  })

  if (!isPaidPlan || data === undefined) {
    return null
  }

  const plan = PLAN_FEATURES[subscriptionPlan]
  const limit = plan.limits.simultaneous_interests
  const planName = plan.name
  const activeInterests = data.count
  const heldCount = Math.min(data.heldCount, activeInterests)
  const workingCount = activeInterests - heldCount

  const percentageUsed = (activeInterests / limit) * 100
  const isNearLimit = percentageUsed >= 75

  // Working slots first, then slots held by the 2h post-cancellation rule.
  const slots = Array.from({ length: limit }, (_, i) =>
    i < workingCount ? "active" : i < activeInterests ? "held" : "free",
  )

  const releaseTime = data.nextReleaseAt
    ? formatTime(data.nextReleaseAt)
    : null
  const tooltip = [
    `Serviços simultâneos: ${activeInterests}/${limit} - ${planName}`,
    heldCount > 0 && releaseTime
      ? `${heldCount} vaga(s) retida(s) por cancelamento. Próxima libera às ${releaseTime}.`
      : null,
  ]
    .filter(Boolean)
    .join("\n")

  return (
    <Sheet open={isStatementOpen} onOpenChange={setIsStatementOpen}>
    <SheetTrigger asChild>
    <button
      type="button"
      title={`${tooltip}\nClique para ver o extrato.`}
      aria-label={`${tooltip}. Ver extrato das vagas.`}
      className={`flex items-center rounded-md bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        compact ? "gap-1.5 px-2 py-1" : "gap-2 px-3 py-1.5"
      }`}
    >
      {/* Barra seccionada */}
      <div className={`flex ${compact ? "gap-0.5" : "gap-1"}`}>
        {slots.map((slot, index) => (
          <div
            key={index}
            className={`h-3 rounded-sm transition-colors ${compact ? "w-1.5" : "w-2"} ${
              slot === "active"
                ? isNearLimit
                  ? "bg-orange-500"
                  : "bg-blue-500"
                : slot === "held"
                  ? "border border-dashed border-orange-500 bg-orange-500/20"
                  : "bg-gray-300 dark:bg-gray-600"
            }`}
          />
        ))}
      </div>

      {/* Texto contador */}
      <span
        className={`text-xs font-semibold whitespace-nowrap ${
          isNearLimit ? "text-orange-600 dark:text-orange-400" : "text-blue-600 dark:text-blue-400"
        }`}
      >
        {activeInterests}/{limit}
      </span>
    </button>
    </SheetTrigger>
    <SheetContent side="right" className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-md">
      <SheetHeader>
        <SheetTitle>Extrato de vagas</SheetTitle>
        <SheetDescription>
          {`${activeInterests} de ${limit} vagas em uso no plano ${planName}.`}
          {heldCount > 0 && releaseTime ? ` ${heldCount} retida(s); a próxima libera às ${releaseTime}.` : ""}
        </SheetDescription>
      </SheetHeader>
      <InterestsStatement open={isStatementOpen} />
    </SheetContent>
    </Sheet>
  )
}

