"use client"

import { useState } from "react"
import { Check, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { SERVICE_CATEGORIES } from "@/lib/service-categories"

type AlertCategoriesDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: string[]
  confirmLabel: string
  busy: boolean
  onConfirm: (categories: string[]) => void
}

export function AlertCategoriesDialog({
  open,
  onOpenChange,
  initial,
  confirmLabel,
  busy,
  onConfirm,
}: AlertCategoriesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && (
          <CategoryPicker initial={initial} confirmLabel={confirmLabel} busy={busy} onConfirm={onConfirm} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CategoryPicker({
  initial,
  confirmLabel,
  busy,
  onConfirm,
}: Pick<AlertCategoriesDialogProps, "initial" | "confirmLabel" | "busy" | "onConfirm">) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial))

  const toggle = (category: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Sua área de atuação</DialogTitle>
        <DialogDescription className="text-pretty">
          Você só vai ser avisado de serviços novos nas áreas que escolher.
        </DialogDescription>
      </DialogHeader>

      <ul className="flex max-h-80 flex-wrap gap-2 overflow-y-auto py-1" aria-label="Áreas de atuação">
        {SERVICE_CATEGORIES.map((category) => {
          const active = selected.has(category)
          return (
            <li key={category}>
              <button
                type="button"
                onClick={() => toggle(category)}
                aria-pressed={active}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                {category}
              </button>
            </li>
          )
        })}
      </ul>

      <DialogFooter className="items-center gap-2 sm:justify-between">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {selected.size === 0
            ? "Escolha ao menos uma área"
            : `${selected.size} ${selected.size === 1 ? "área escolhida" : "áreas escolhidas"}`}
        </p>
        <Button
          onClick={() => onConfirm(SERVICE_CATEGORIES.filter((category) => selected.has(category)))}
          disabled={busy || selected.size === 0}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  )
}
