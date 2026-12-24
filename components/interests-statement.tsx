"use client"

import useSWR from "swr"
import { formatRelativeDay, formatTime } from "@/lib/format-date"
import {
  INTEREST_STATEMENT_KEY,
  fetchInterestStatement,
  type InterestStatementItem,
} from "@/lib/active-interests-client"

const KIND_LABEL: Record<InterestStatementItem["kind"], string> = {
  active: "Ocupando",
  held: "Retida",
  released: "Liberada",
}

const KIND_MARKER: Record<InterestStatementItem["kind"], string> = {
  active: "bg-blue-500",
  held: "border border-dashed border-orange-500 bg-orange-500/20",
  released: "bg-gray-300 dark:bg-gray-600",
}

const KIND_TEXT: Record<InterestStatementItem["kind"], string> = {
  active: "text-blue-600 dark:text-blue-400",
  held: "text-orange-600 dark:text-orange-400",
  released: "text-gray-500 dark:text-gray-400",
}

function StatementRow({ item }: { item: InterestStatementItem }) {
  return (
    <li className="flex gap-3 py-3">
      <span aria-hidden className={`mt-1 h-3 w-2 shrink-0 rounded-sm ${KIND_MARKER[item.kind]}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{item.title}</p>
          {item.at && (
            <time dateTime={item.at} className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
              {formatRelativeDay(item.at)}
            </time>
          )}
        </div>
        <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-300 text-pretty">{item.reason}</p>
        <p className={`text-xs font-semibold ${KIND_TEXT[item.kind]}`}>
          {KIND_LABEL[item.kind]}
          {item.kind === "held" && item.releaseAt ? ` até ${formatTime(item.releaseAt)}` : ""}
        </p>
      </div>
    </li>
  )
}

export function InterestsStatement({ open }: { open: boolean }) {
  const { data, error, isLoading } = useSWR(open ? INTEREST_STATEMENT_KEY : null, fetchInterestStatement, {
    revalidateOnFocus: true,
  })

  if (isLoading) {
    return <p className="py-6 text-sm text-gray-500 dark:text-gray-400">Carregando extrato...</p>
  }
  if (error) {
    return <p className="py-6 text-sm text-red-600 dark:text-red-400">Não foi possível carregar o extrato.</p>
  }
  if (!data?.length) {
    return (
      <p className="py-6 text-sm text-gray-500 dark:text-gray-400">
        Você ainda não demonstrou interesse em nenhum pedido.
      </p>
    )
  }

  return <ul className="divide-y divide-gray-200 dark:divide-gray-800">{data.map((item) => <StatementRow key={item.needId} item={item} />)}</ul>
}
