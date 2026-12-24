"use client"

import { useState } from "react"
import useSWR from "swr"
import { Clock, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/use-toast"
import { getStaleCheckState, keepNeedOpen } from "@/lib/requester-confirmation"

export function StaleNeedBanner({ needId }: { needId: string }) {
  const { data, mutate } = useSWR(["stale-check", needId], () => getStaleCheckState(needId))
  const [pending, setPending] = useState(false)

  if (!data?.pending) return null

  const closesAt = data.closesAt
    ? new Date(data.closesAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })
    : null

  const handleKeepOpen = async () => {
    setPending(true)
    const result = await keepNeedOpen(needId)
    setPending(false)
    if (!result.ok) {
      toast({ title: result.error || "Não foi possível confirmar.", variant: "destructive" })
      return
    }
    await mutate({ pending: false }, { revalidate: false })
    toast({ title: "Pedido mantido aberto", description: "Ele continua visível para os profissionais." })
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30"
    >
      <div className="flex items-start gap-2">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Você ainda precisa deste serviço?</p>
          <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
            {closesAt
              ? `Este pedido está parado. Sem confirmação, ele será encerrado em ${closesAt}.`
              : "Este pedido está parado. Sem confirmação, ele será encerrado em breve."}
          </p>
        </div>
      </div>
      <Button onClick={handleKeepOpen} disabled={pending} size="sm" className="h-9 self-start">
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        Sim, ainda preciso
      </Button>
    </div>
  )
}
