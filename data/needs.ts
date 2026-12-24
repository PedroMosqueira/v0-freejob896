// This file defines the types and initial seed data for the needs store.

// aguardando_avaliacao: the professional marked the job done; the requester rates it or reports it was not done.
// nao_realizado: the requester reported the job was not done (recorded as a 1-star rating).
export type NeedStatus =
  | "aberto"
  | "visita-proposta"
  | "aceito"
  | "aguardando_avaliacao"
  | "concluido"
  | "nao_realizado"
  | "cancelado"

export const NEED_STATUS_LABELS: Record<string, string> = {
  aberto: "Aberto",
  "visita-proposta": "Visita proposta",
  aceito: "Em execução",
  aguardando_avaliacao: "Aguardando avaliação",
  concluido: "Concluído",
  nao_realizado: "Não realizado",
  cancelado: "Cancelado",
}

export function getNeedStatusLabel(status: string): string {
  return NEED_STATUS_LABELS[status] ?? status
}

// Novo tipo para propostas de profissionais
export type ProposalType = "visit_proposal" | "direct_acceptance" | "interest_only"
export type ProposalStatus =
  | "pending"
  | "accepted_by_requester"
  | "declined_by_requester"
  | "interested"
  | "accepted_by_professional"
  | "declined_by_professional"
  | "cancelled" // Added cancelled status for bids replaced by newer bids

export type NeedProposal = {
  id: string
  professional_email?: string
  bid_amount?: number
  reconfirm_requested_at?: string | null
  needId: string // ID do serviço ao qual a proposta se refere
  professionalEmail: string
  type: ProposalType
  message?: string
  whenISO?: string // ISO string date for the proposed visit time (only for visit_proposal)
  status: ProposalStatus // Status da proposta (pendente, aceita pelo solicitante, recusada pelo solicitante)
  createdAt: string // ISO string date
  acceptedAt?: string // ISO string date when requester accepted this specific proposal
  bidAmount?: number // Valor do lance do profissional (em BRL)
  platformFee?: number // Taxa da plataforma (10% do lance)
  totalAmount?: number // Valor total que o solicitante pagará (lance + taxa)
}

export type ChatMessageType = "user" | "system" | "bid"

export type ChatMessage = {
  id: string
  email?: string // Present if type is 'user'
  text: string
  content?: string
  createdAt: string // ISO string date
  type: ChatMessageType
  metadata?: {
    bidAmount?: number
    platformFee?: number
    totalAmount?: number
    proposalId?: string
    status?: "pending" | "accepted" | "declined" | "cancelled"
    /** Present when the bid includes expenses; bidAmount is then the total (service + expenses). */
    serviceAmount?: number
    expenses?: BidExpenses
  }
}

export type BidExpenses = {
  materials: number
  travel: number
}

// NOVO TIPO: Representa um thread de chat individual
export type ChatThread = {
  id: string // ID do thread de chat
  needId: string
  requesterEmail: string
  professionalEmail: string
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
  lastReadByRequester?: string // ISO string date when requester last read the chat
  lastReadByProfessional?: string // ISO string date when professional last read the chat
}

export type Need = {
  id: string
  title: string
  description?: string
  category: string
  city: string
  neighborhood?: string
  state?: string
  latitude?: number
  longitude?: number
  requesterEmail: string
  status: NeedStatus
  createdAt: string
  proposals: NeedProposal[]
  images?: string[]
  imageUrl?: string
  professionalEmail?: string
  distance?: number
  isRemote?: boolean
}

export type NewNeedInput = Omit<Need, "id" | "status" | "createdAt" | "proposals">
