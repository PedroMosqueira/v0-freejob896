"use client"

import { useState } from "react"
import useSWR from "swr"
import { MapPin, Briefcase } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import type { PublicNeedPreview } from "@/app/api/public/needs/route"
import { getCategoryImage } from "@/lib/category-images"
import { SERVICE_CATEGORIES } from "@/lib/service-categories"

function formatLocation(need: PublicNeedPreview) {
  const place = [need.neighborhood, need.city].filter(Boolean).join(", ")
  return need.state ? `${place}${place ? " - " : ""}${need.state}` : place
}

type PreviewResponse = { needs: PublicNeedPreview[]; categories: string[] }

const fetcher = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error("Falha ao carregar serviços")
  return (await response.json()) as PreviewResponse
}

const ALL_NEEDS_KEY = "/api/public/needs"

interface GuestNeedsPreviewProps {
  onInterest: (needId: string) => void
}

export function GuestNeedsPreview({ onInterest }: GuestNeedsPreviewProps) {
  const [category, setCategory] = useState<string | null>(null)
  const swrOptions = { revalidateOnFocus: false, keepPreviousData: true }
  const { data: allData } = useSWR(ALL_NEEDS_KEY, fetcher, swrOptions)
  const { data, error, isLoading } = useSWR(
    category ? `${ALL_NEEDS_KEY}?category=${encodeURIComponent(category)}` : ALL_NEEDS_KEY,
    fetcher,
    swrOptions,
  )
  const categories = allData?.categories ?? []
  const needs = data?.needs ?? []

  return (
    <div className="flex flex-col gap-4">
      {categories.length > 1 && (
        <CategoryFilter categories={categories} selected={category} onSelect={setCategory} />
      )}
      <NeedsList needs={needs} error={!!error} isLoading={isLoading && !data} category={category} onInterest={onInterest} />
    </div>
  )
}

function CategoryFilter({
  categories,
  selected,
  onSelect,
}: {
  categories: string[]
  selected: string | null
  onSelect: (category: string | null) => void
}) {
  const options: { label: string; value: string | null }[] = [
    { label: "Todas", value: null },
    ...categories.map((name) => ({ label: name, value: name })),
  ]

  return (
    <div role="group" aria-label="Filtrar por categoria" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {options.map((option) => {
        const active = option.value === selected
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.value)}
            className={`flex-shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-card-foreground hover:bg-muted"
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function NeedsList({
  needs,
  error,
  isLoading,
  category,
  onInterest,
}: {
  needs: PublicNeedPreview[]
  error: boolean
  isLoading: boolean
  category: string | null
  onInterest: (needId: string) => void
}) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando serviços">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="h-28 w-full animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    )
  }

  if (!error && needs.length === 0 && !category) {
    return (
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-card-foreground">Os pedidos abertos aparecem aqui</p>
          <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
            Agora não há nenhum aberto. Crie sua conta, escolha o que você faz e receba um aviso quando surgir um
            pedido perto de você.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Categorias atendidas</p>
          <ul className="flex flex-wrap gap-1.5">
            {SERVICE_CATEGORIES.filter((name) => name !== "Outros").map((name) => (
              <li key={name}>
                <Badge variant="secondary" className="text-xs font-medium">
                  {name}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
        <ol className="flex flex-col gap-1.5 text-sm leading-relaxed text-muted-foreground">
          <li>1. O cliente descreve o serviço e publica o pedido.</li>
          <li>2. Você vê os pedidos da sua região e demonstra interesse.</li>
          <li>3. Vocês conversam pelo chat e você envia sua proposta.</li>
        </ol>
      </div>
    )
  }

  if (error || needs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-6 text-center">
        <Briefcase className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
          {error
            ? "Não foi possível carregar os serviços agora."
            : category
              ? `Nenhum pedido de ${category} aberto agora. Entre para ser avisado quando surgir um.`
              : "Nenhum serviço aberto no momento. Entre para receber avisos de novos pedidos."}
        </p>
      </div>
    )
  }

  return (
    <ul className="flex flex-col gap-3" aria-live="polite">
      {needs.map((need) => (
        <li key={need.id} className="flex gap-3 rounded-xl border border-border bg-card p-3">
          <img
            src={need.image || getCategoryImage(need.category)}
            alt=""
            className="h-20 w-20 flex-shrink-0 rounded-lg object-cover"
            loading="lazy"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Badge variant="secondary" className="w-fit text-xs font-medium">
              {need.category}
            </Badge>
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-card-foreground">{need.title}</h3>
            {formatLocation(need) && (
              <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{formatLocation(need)}</span>
              </p>
            )}
            <Button size="sm" className="mt-auto h-8 w-fit" onClick={() => onInterest(need.id)}>
              Tenho interesse
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}
