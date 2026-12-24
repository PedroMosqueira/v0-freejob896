"use client"

import { formatDateTime } from "@/lib/format-date"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  CheckCircle,
  AlertCircle,
  XCircle,
  Calendar,
  MessageSquare,
  User,
  Star,
  ThumbsUp,
  ThumbsDown,
  Ban,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import { useState, useEffect } from "react"
import { useAuth } from "@/hooks/use-auth"
import { useToast } from "@/hooks/use-toast"
import { mutate } from "swr"
import { ACTIVE_INTERESTS_KEY } from "@/lib/active-interests-client"
import {
  updateNeedStatus,
  professionalMarkCompleted,
  requesterReportServiceNotDone,
  cancelNeed,
  acceptProposal,
  declineProposal,
  professionalRespondToVisit,
  professionalCancelService,
  requesterCancelExecution,
  type Need,
  type NeedStatus,
  type NeedProposal,
  addNeedProposal,
  startChat,
  getNeed,
  type ProposalType,
} from "@/lib/needs-store"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { canUserRate } from "@/lib/ratings"
import { Textarea } from "@/components/ui/textarea"
import ChatManagementDialog from "@/components/chat-management-dialog"
import ChatDialog from "@/components/chat-dialog"
import ImageViewerDialog from "@/components/image-viewer-dialog"
import InterestDialog from "@/components/interest-dialog"
  import EditNeedDialog from "@/components/edit-need-dialog"
  import { StaleNeedBanner } from "@/components/stale-need-banner"
import { formatDistance } from "@/lib/calculate-distance"
import RatingDialog from "@/components/rating-dialog"
import { getNeedStatusLabel } from "@/data/needs"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import Link from "next/link"
import { formatCurrency } from "@/lib/pricing"
import { getCategoryImage } from "@/lib/category-images"

// Assuming getUserProfile is defined elsewhere and fetches user details
// import { getUserProfile } from "@/lib/user-profiles"; // Placeholder

// Mock getUserProfile for now if it's not provided
const getUserProfile = async (email: string) => {
  const supabase = createSupabaseBrowserClient()

  // Fetch from 'users' table directly
  const { data, error } = await supabase
    .from("users")
    .select("full_name, profile_image_url, rating")
    .eq("email", email)
    .single()

  if (error) {
    console.error(`Error fetching user profile for ${email}:`, error)
    return null
  }

  if (data) {
    return {
      fullName: data.full_name,
      photoUrl: data.profile_image_url,
      rating: data.rating,
    }
  }

  return null
}

interface NeedDetailsDialogProps {
  need: Need
  isOpen: boolean
  onClose: () => void
  onStatusUpdate?: () => void
  justPublished?: boolean
  }
  
export default function NeedDetailsDialog({
  need,
  isOpen,
  onClose,
  onStatusUpdate,
  justPublished = false,
}: NeedDetailsDialogProps) {
  const { email, isLoading: authLoading } = useAuth()
  const { toast } = useToast()
  const notifyError = (description: string) =>
    toast({ title: "Algo deu errado", description, variant: "destructive" })
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [hasMarkedAsCompleted, setHasMarkedAsCompleted] = useState(false)
  const [showCancelConfirmation, setShowCancelConfirmation] = useState(false)
  const [showExecutionCancel, setShowExecutionCancel] = useState(false)
  const [executionCancelReason, setExecutionCancelReason] = useState("")
  const [executionCancelError, setExecutionCancelError] = useState<string | null>(null)
  const [isCancellingExecution, setIsCancellingExecution] = useState(false)
  const [showProfessionalCancelConfirmation, setShowProfessionalCancelConfirmation] = useState(false)
  const [professionalCancelReason, setProfessionalCancelReason] = useState("")
  const [isCancelingByProfessional, setIsCancelingByProfessional] = useState(false)
  const [proposals, setProposals] = useState<NeedProposal[]>([])
  const [isLoadingProposals, setIsLoadingProposals] = useState(false)
  const [acceptingProposalId, setAcceptingProposalId] = useState<string | null>(null)
  const [showRatingDialog, setShowRatingDialog] = useState(false)
  const [showNotDoneConfirmation, setShowNotDoneConfirmation] = useState(false)
  const [notDoneDetails, setNotDoneDetails] = useState("")
  const [professionalToRate, setProfessionalToRate] = useState<string | null>(null)
  const [canRateProfessional, setCanRateProfessional] = useState(false)
  const [isCheckingRating, setIsCheckingRating] = useState(false)
  const [showVisitResponse, setShowVisitResponse] = useState(false)
  const [visitResponseMessage, setVisitResponseMessage] = useState("")
  const [visitBidAmount, setVisitBidAmount] = useState("")
  const [isRespondingToVisit, setIsRespondingToVisit] = useState(false)
  const [visitResponseType, setVisitResponseType] = useState<"accept" | "decline" | null>(null)
  const [selectedNeedForChatManagement, setSelectedNeedForChatManagement] = useState<Need | null>(null)
  const [selectedImage, setSelectedImage] = useState<{ url: string; alt: string } | null>(null)
  const [showInterestDialog, setShowInterestDialog] = useState(false)
  const [isSendingInterest, setIsSendingInterest] = useState(false)
  const [selectedProfessionalChat, setSelectedProfessionalChat] = useState<{
    email: string
    chatThreadId: string
  } | null>(null)
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [currentImageIndex, setCurrentImageIndex] = useState(0)
  const [requesterProfile, setRequesterProfile] = useState<{
    id: string | null
    name: string | null
    profileImageUrl: string | null
  } | null>(null)
  const [hasExpressedInterest, setHasExpressedInterest] = useState(false)
  const [currentNeed, setCurrentNeed] = useState<Need>(need)
  const [professionalProfiles, setProfessionalProfiles] = useState<
    Record<string, { fullName: string; photoUrl?: string; rating?: number }>
  >({}) // Added rating here

  useEffect(() => {
    setCurrentNeed(need)
  }, [need])

  const handlePreviousImage = () => {
    setCurrentImageIndex((prev) => (prev > 0 ? prev - 1 : (currentNeed.images?.length || 1) - 1))
  }

  const handleNextImage = () => {
    setCurrentImageIndex((prev) => (prev < (currentNeed.images?.length || 1) - 1 ? prev + 1 : 0))
  }

  useEffect(() => {
    if (!currentNeed) return
    if (isOpen) {
      setCurrentImageIndex(0)
      fetchProposals()
      fetchRequesterProfile()
      setHasMarkedAsCompleted(false)
    }
  }, [isOpen, currentNeed?.id, email, currentNeed?.status, currentNeed?.requesterEmail])

  // Runs after proposals load so the accepted professional is known.
  useEffect(() => {
    if (!isOpen || !email) return
    if (currentNeed.status !== "concluido" && currentNeed.status !== "aguardando_avaliacao") {
      setCanRateProfessional(false)
      return
    }
    checkCanRate()
  }, [isOpen, email, currentNeed?.id, currentNeed?.status, proposals])

  useEffect(() => {
    if (!isOpen || !currentNeed) return

    const supabase = createSupabaseBrowserClient()

    const channel = supabase
      .channel(`need_and_proposals_${currentNeed.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "need_proposals",
          filter: `need_id=eq.${currentNeed.id}`,
        },
        (payload: { new: Record<string, unknown> }) => {
          fetchProposals()
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "needs",
          filter: `id=eq.${currentNeed.id}`,
        },
        (payload: { new: Record<string, unknown> }) => {
          // Update currentNeed state with new data
          if (payload.new) {
            setCurrentNeed((prev) => ({
              ...prev,
              ...(payload.new as any),
            }))
            // Notify parent component
            onStatusUpdate?.()
          }
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [isOpen, currentNeed?.id, onStatusUpdate])

  // Realtime may not deliver every change, so poll while the modal is open and on focus.
  useEffect(() => {
    if (!isOpen || !currentNeed?.id) return
    const needId = currentNeed.id
    const refresh = async () => {
      if (document.visibilityState !== "visible") return
      const fresh = await getNeed(needId).catch(() => undefined)
      if (fresh) {
        setCurrentNeed((prev) =>
          prev.id === fresh.id ? { ...prev, ...fresh, distance: prev.distance } : prev,
        )
      }
      void fetchProposals(true)
    }
    const handleNeedChanged = (event: Event) => {
      const changedId = (event as CustomEvent<{ needId?: string }>).detail?.needId
      if (!changedId || changedId === needId) {
        void refresh()
        onStatusUpdate?.()
      }
    }
    const interval = setInterval(refresh, 15000)
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("focus", refresh)
    window.addEventListener("new-notification", refresh)
    window.addEventListener("freejob:need-changed", handleNeedChanged)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("focus", refresh)
      window.removeEventListener("new-notification", refresh)
      window.removeEventListener("freejob:need-changed", handleNeedChanged)
    }
  }, [isOpen, currentNeed?.id])

  const fetchProposals = async (silent = false) => {
    if (!currentNeed) {
      console.warn("[v0] fetchProposals called but currentNeed is null")
      return
    }
    if (!silent) setIsLoadingProposals(true)
    try {
      const supabase = createSupabaseBrowserClient()
      const { data, error } = await supabase
        .from("need_proposals")
        .select("*")
        .eq("need_id", currentNeed.id)
        .order("created_at", { ascending: false })

      if (error) throw error
      setProposals(data || [])

      if (data && data.length > 0) {
        const professionalEmails = Array.from(
          new Set(
            (data as NeedProposal[])
              .map((p) => p.professional_email)
              .filter((e): e is string => Boolean(e)),
          ),
        )
        const profiles: Record<string, { fullName: string; photoUrl?: string; rating?: number }> = {} // Added rating here

        await Promise.all(
          professionalEmails.map(async (email) => {
            try {
              const profile = await getUserProfile(email)
              if (profile) {
                profiles[email] = {
                  fullName: profile.fullName || email.split("@")[0],
                  photoUrl: profile.photoUrl,
                  rating: profile.rating, // Add rating
                }
              }
            } catch (error) {
              console.error(`Error fetching profile for ${email}:`, error)
              profiles[email] = {
                fullName: email.split("@")[0],
              }
            }
          }),
        )

        setProfessionalProfiles(profiles)
      }
    } catch (error) {
      console.error("Erro ao buscar propostas:", error)
    } finally {
      setIsLoadingProposals(false)
    }
  }

  const fetchRequesterProfile = async () => {
    if (!currentNeed) {
      console.warn("[v0] fetchRequesterProfile called but currentNeed is null")
      return
    }
    try {
      const supabase = createSupabaseBrowserClient()
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("id, full_name, first_name, profile_image_url")
        .eq("email", currentNeed.requesterEmail)
        .single()

        if (userError) {
          console.error("[v0] Error fetching from users table:", userError)
          return
        }

        setRequesterProfile({
          id: userData?.id || null,
          name: userData?.full_name?.trim() || userData?.first_name?.trim() || null,
          profileImageUrl: userData?.profile_image_url || null,
        })
    } catch (error) {
      console.error("[v0] Error fetching requester profile:", error)
    }
  }

  // The status badge and actions read currentNeed, so it must reflect the server right after an action.
  const refreshNeedFromServer = async () => {
    const fresh = await getNeed(currentNeed.id).catch(() => undefined)
    if (fresh) {
      setCurrentNeed((prev) => (prev.id === fresh.id ? { ...prev, ...fresh, distance: prev.distance } : prev))
    }
    await fetchProposals(true)
    onStatusUpdate?.()
  }

  const handleAcceptProposal = async (proposalId: string) => {
    if (!email) return

    setAcceptingProposalId(proposalId)
    try {
      // acceptProposal notifies the professional (bell + push) on the server.
      await acceptProposal(proposalId, currentNeed.id, email)

      setCurrentNeed((prev) => ({ ...prev, status: prev.status === "aberto" ? "aceito" : prev.status }))
      await refreshNeedFromServer()

      toast({
        title: "Proposta aceita!",
        description: "O profissional foi notificado e o serviço está em execução.",
        variant: "success",
      })
    } catch (error) {
      console.error("Erro ao aceitar proposta:", error)
      notifyError(error instanceof Error && error.message ? error.message : "Erro ao aceitar proposta. Tente novamente.")
    } finally {
      setAcceptingProposalId(null)
    }
  }

  const getStatusBadgeClass = (s: NeedStatus) => {
    switch (s) {
      case "aberto":
        return "bg-green-500 text-white"
      case "visita-proposta":
        return "bg-yellow-500 text-white"
      case "aceito":
        return "bg-blue-500 text-white"
      case "aguardando_avaliacao":
        return "bg-amber-500 text-white"
      case "concluido":
        return "bg-purple-500 text-white"
      case "nao_realizado":
      case "cancelado":
        return "bg-red-500 text-white"
      default:
        return "bg-gray-500 text-white"
    }
  }

  const handleMarkAsCompleted = async () => {
    if (!email) return

    setHasMarkedAsCompleted(true)
    setIsUpdatingStatus(true)
    try {
      await professionalMarkCompleted(currentNeed.id)
      setShowConfirmation(false)
      setCurrentNeed((prev) => ({ ...prev, status: "aguardando_avaliacao" }))
      await refreshNeedFromServer()
      void mutate(ACTIVE_INTERESTS_KEY)
      window.dispatchEvent(new CustomEvent("freejob:need-changed", { detail: { needId: currentNeed.id } }))
      toast({
        title: "Serviço marcado como concluído",
        description: "Agora o cliente pode avaliar o serviço. Você já pode avaliar o cliente.",
        variant: "success",
      })
    } catch (error) {
      setHasMarkedAsCompleted(false)
      console.error("Erro ao marcar como concluído:", error)
      notifyError(error instanceof Error ? error.message : "Erro ao marcar serviço como concluído. Tente novamente.")
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  const handleReportNotDone = async () => {
    setIsUpdatingStatus(true)
    try {
      await requesterReportServiceNotDone(currentNeed.id, notDoneDetails)
      setShowNotDoneConfirmation(false)
      setNotDoneDetails("")
      onStatusUpdate?.()
    } catch (error) {
      console.error("Erro ao informar serviço não realizado:", error)
      notifyError(error instanceof Error ? error.message : "Erro ao registrar. Tente novamente.")
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  const handleDeclineProposal = async (proposalId: string) => {
    try {
      await declineProposal(proposalId)
      await fetchProposals()
      onStatusUpdate?.()
    } catch (error) {
      console.error("Erro ao recusar proposta:", error)
      notifyError(error instanceof Error ? error.message : "Erro ao recusar proposta. Tente novamente.")
    }
  }

  const handleCancelService = async () => {
    if (!email) return

    setIsUpdatingStatus(true)
    try {
      await cancelNeed(currentNeed.id, email)
      setShowCancelConfirmation(false)
      onStatusUpdate?.()
      onClose()
    } catch (error) {
      console.error("Erro ao cancelar serviço:", error)
      notifyError(`Erro ao cancelar serviço: ${error instanceof Error ? error.message : "Tente novamente."}`)
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  const handleCancelExecution = async () => {
    if (!email) return

    setIsCancellingExecution(true)
    setExecutionCancelError(null)
    try {
      const result = await requesterCancelExecution({
        needId: currentNeed.id,
        requesterEmail: email,
        reason: executionCancelReason,
      })
      if (!result.ok) {
        setExecutionCancelError(result.error)
        return
      }
      setShowExecutionCancel(false)
      setExecutionCancelReason("")
      onStatusUpdate?.()
      onClose()
    } catch (error) {
      console.error("Erro ao cancelar execução:", error)
      setExecutionCancelError("Não foi possível cancelar a execução. Tente novamente.")
    } finally {
      setIsCancellingExecution(false)
    }
  }

  const getRatingTarget = () => {
    const accepted = proposals.find(
      (p) => p.status === "accepted_by_requester" || p.status === "accepted_by_professional",
    )
    if (!accepted?.professional_email || !email) return null

    if (email === currentNeed.requesterEmail) {
      return { email: accepted.professional_email, role: "professional" as const }
    }
    if (accepted.professional_email.toLowerCase() === email.toLowerCase() && currentNeed.requesterEmail) {
      return { email: currentNeed.requesterEmail, role: "requester" as const }
    }
    return null
  }

  const checkCanRate = async () => {
    const target = getRatingTarget()
    if (!target) {
      setCanRateProfessional(false)
      return
    }

    setIsCheckingRating(true)
    try {
      const result = await canUserRate(target.email, currentNeed.id)
      setCanRateProfessional(result.canRate)
    } catch (error) {
      console.error("Erro ao verificar se pode avaliar:", error)
      setCanRateProfessional(false)
    } finally {
      setIsCheckingRating(false)
    }
  }

  const handleProfessionalVisitResponse = async (accepted: boolean) => {
    if (!email) return

    const professionalProposal = proposals.find(
      (p) => p.professional_email === email && p.status === "accepted_by_requester" && p.type === "visit_proposal",
    )

    if (!professionalProposal) return

    setIsRespondingToVisit(true)
    try {
      await professionalRespondToVisit({
        proposalId: professionalProposal.id,
        needId: currentNeed.id,
        professionalEmail: email,
        accepted,
        message: visitResponseMessage || undefined,
        // Pass bid amount if accepting
        bidAmount: accepted ? Number(visitBidAmount) : undefined,
      })

      setShowVisitResponse(false)
      setVisitResponseMessage("")
      setVisitResponseType(null)
      setVisitBidAmount("")
      await fetchProposals()
      onStatusUpdate?.()
    } catch (error) {
      console.error("Erro ao responder à visita:", error)
      notifyError(`Erro ao responder à visita: ${error instanceof Error ? error.message : "Tente novamente."}`)
    } finally {
      setIsRespondingToVisit(false)
    }
  }

  const handleProfessionalCancelService = async () => {
    if (!email) return

    setIsCancelingByProfessional(true)
    try {
      await professionalCancelService({
        needId: currentNeed.id,
        professionalEmail: email,
        reason: professionalCancelReason || undefined,
      })

      setShowProfessionalCancelConfirmation(false)
      setProfessionalCancelReason("")
      onStatusUpdate?.()
      onClose()
    } catch (error) {
      console.error("Erro ao cancelar serviço:", error)
      notifyError(`Erro ao cancelar serviço: ${error instanceof Error ? error.message : "Tente novamente."}`)
    } finally {
      setIsCancelingByProfessional(false)
    }
  }

  const handleOpenChatWithProfessional = async (professionalEmail: string) => {
    try {
      const supabase = createSupabaseBrowserClient()

      // Check if chat thread already exists
      const { data: existingThread, error: fetchError } = await supabase
        .from("chat_threads")
        .select("*")
        .eq("need_id", currentNeed.id)
        .eq("professional_email", professionalEmail)
        .eq("requester_email", currentNeed.requesterEmail)
        .maybeSingle()

      if (fetchError && fetchError.code !== "PGRST116") {
        throw fetchError
      }

      let chatThreadId: string

      if (existingThread) {
        chatThreadId = existingThread.id
      } else {
        // Create new chat thread with correct column structure
        const { data: newThread, error: createError } = await supabase
          .from("chat_threads")
          .insert({
            need_id: currentNeed.id,
            professional_email: professionalEmail,
            requester_email: currentNeed.requesterEmail,
            messages_json: [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select()
          .single()

        if (createError) throw createError
        chatThreadId = newThread.id
      }

      setSelectedProfessionalChat({
        email: professionalEmail,
        chatThreadId,
      })
    } catch (error) {
      console.error("Erro ao abrir chat com profissional:", error)
      notifyError("Erro ao abrir chat. Tente novamente.")
    }
  }

  if (!currentNeed) {
    return null
  }

  // Derived variables that depend on email and currentNeed
  const acceptedProposal = proposals.find(
    (p) => p.status === "accepted_by_requester" || p.status === "accepted_by_professional",
  )

  const professionalAcceptedVisitProposal = proposals.find(
    (p) => p.type === "visit_proposal" && p.status === "accepted_by_professional" && p.professional_email !== email,
  )

  const professionalAcceptedProposal = proposals.find(
    (p) =>
      p.professional_email === email &&
      (p.status === "accepted_by_requester" || p.status === "accepted_by_professional"),
  )
  const isClosedStatus = ["aguardando_avaliacao", "concluido", "nao_realizado", "cancelado"].includes(
    currentNeed.status,
  )
  const canProfessionalCancel = !!professionalAcceptedProposal && !isClosedStatus

  const professionalVisitProposal = proposals.find(
    (p) => p.professional_email === email && p.status === "accepted_by_requester" && p.type === "visit_proposal",
  )
  const canRespondToVisit = !!professionalVisitProposal && currentNeed.status === "aceito"

  // A withdrawn interest puts the card back to its initial "Tenho Interesse" state.
  const hasShownInterest = proposals.some(
    (p) =>
      p.professional_email?.toLowerCase() === email?.toLowerCase() &&
      p.type === "interest_only" &&
      p.status !== "declined_by_professional",
  )

  // The chosen professional marks the job done first; the requester then rates it or reports it was not done.
  const canProfessionalMarkCompleted =
    !!professionalAcceptedProposal && currentNeed.status === "aceito" && !hasMarkedAsCompleted

  const canCancelService = email === currentNeed.requesterEmail && !isClosedStatus
  const isRequester = email === currentNeed.requesterEmail
  const canCancelExecution = isRequester && currentNeed.status === "aceito"
  const showPublishedGuide =
    justPublished && isRequester && currentNeed.status === "aberto" && proposals.length === 0
  // Bids live only in the chat, so the chat is the main action unless "Tenho Interesse" comes first.
  const isChatPrimaryAction = isRequester || currentNeed.status !== "aberto" || hasShownInterest
  const chatButtonLabel =
    !isRequester && currentNeed.status === "aberto" ? "Abrir chat e enviar proposta" : "Abrir chat"
  const isAwaitingReview =
    isRequester && currentNeed.status === "aguardando_avaliacao" && !!acceptedProposal && canRateProfessional
  const canRate = isRequester && currentNeed.status === "concluido" && canRateProfessional
  const canRateRequester =
    !isRequester &&
    !!professionalAcceptedProposal &&
    (currentNeed.status === "aguardando_avaliacao" || currentNeed.status === "concluido") &&
    canRateProfessional

  const handleRateClick = () => {
    const target = getRatingTarget()
    if (!target) {
      notifyError("Erro: Não foi possível encontrar o usuário para avaliar.")
      return
    }

    setProfessionalToRate(target.email)
    setShowRatingDialog(true)
  }

  const handleRatingSuccess = () => {
    setShowRatingDialog(false)
    setProfessionalToRate(null)
    setCanRateProfessional(false)
    setShowNotDoneConfirmation(false)
    // The server closes the request when the requester rates; mirror it so the review prompt disappears now.
    if (isRequester && currentNeed.status === "aguardando_avaliacao") {
      setCurrentNeed({ ...currentNeed, status: "concluido" })
    }
    onStatusUpdate?.()
  }

  return (
    <>
      {/* Hidden (not unmounted) while a chat opened from here is showing, so only one modal is on screen. */}
      <Dialog
        open={isOpen && !selectedProfessionalChat && !selectedNeedForChatManagement}
        onOpenChange={(open) => !open && onClose()}
      >
        <DialogContent className="w-[95vw] sm:max-w-[380px] md:max-w-[420px] lg:max-w-[450px] flex flex-col max-h-[90vh] md:max-h-[85vh] lg:max-h-[80vh] p-0 gap-0 overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-gray-300 dark:[&::-webkit-scrollbar-thumb]:bg-gray-600 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:hover:bg-gray-400 dark:[&::-webkit-scrollbar-thumb]:hover:bg-gray-500">
          {currentNeed.images && currentNeed.images.length > 0 && (
            <div className="relative w-full h-[380px] sm:h-[380px] md:h-[420px] lg:h-[450px] bg-gray-100 dark:bg-gray-800 flex-shrink-0 overflow-hidden">
              <img
                src={currentNeed.images[currentImageIndex] || "/placeholder.svg"}
                alt={`Imagem ${currentImageIndex + 1}`}
                className="w-full h-full object-cover cursor-zoom-in"
                onClick={() =>
                  setSelectedImage({
                    url: currentNeed.images![currentImageIndex],
                    alt: `Imagem do serviço ${currentNeed.title} ${currentImageIndex + 1}`,
                  })
                }
              />

              {currentNeed.images.length > 1 && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full h-8 w-8"
                    onClick={handlePreviousImage}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full h-8 w-8"
                    onClick={handleNextImage}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>

                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {currentNeed.images.map((_, index) => (
                      <button
                        key={index}
                        className={`h-1.5 rounded-full transition-all ${
                          index === currentImageIndex ? "w-6 bg-white" : "w-1.5 bg-white/50 hover:bg-white/75"
                        }`}
                        onClick={() => setCurrentImageIndex(index)}
                        aria-label={`Ir para imagem ${index + 1}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {(!currentNeed.images || currentNeed.images.length === 0) && (
            <div className="relative h-56 w-full flex-shrink-0 overflow-hidden bg-gray-100 dark:bg-gray-800 sm:h-64">
              <img
                src={getCategoryImage(currentNeed.category)}
                alt={`Imagem ilustrativa de ${currentNeed.category}`}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                Imagem ilustrativa
              </span>
            </div>
          )}

          {showPublishedGuide && (
            <div className="px-6 pt-5">
              <div
                role="status"
                className="flex flex-col gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-green-900 dark:border-green-900 dark:bg-green-950/60 dark:text-green-100"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 flex-shrink-0 text-green-600 dark:text-green-400" aria-hidden="true" />
                  <p className="text-base font-semibold">Pedido publicado! Agora é só aguardar.</p>
                </div>
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed">
                  <li>Profissionais da sua região já estão vendo o seu pedido.</li>
                  <li>Quando alguém tiver interesse, você recebe uma notificação.</li>
                  <li>Aí é só abrir o chat, conversar e escolher a melhor proposta.</li>
                </ol>
                <p className="text-sm leading-relaxed opacity-90">
                  Você não precisa fazer mais nada agora. O pedido fica salvo em Minhas Solicitações.
                </p>
              </div>
            </div>
          )}

          <div className="px-6 pt-4">
            <DialogHeader className="pb-3">
              <div className="flex items-center justify-between">
                <DialogTitle className="text-xl">{currentNeed.title}</DialogTitle>
              </div>
            </DialogHeader>
          </div>

          <div className="px-6 pb-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Link
                  href={requesterProfile?.id ? `/profile/${requesterProfile.id}` : "#"}
                  aria-disabled={!requesterProfile?.id}
                  onClick={(e) => {
                    if (!requesterProfile?.id) e.preventDefault()
                  }}
                  className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <Avatar className="h-6 w-6">
                    {requesterProfile?.profileImageUrl && (
                      <AvatarImage
                        src={requesterProfile.profileImageUrl || "/placeholder.svg"}
                        alt={requesterProfile.name || "Usuário"}
                      />
                    )}
                    <AvatarFallback className="text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300">
                      {requesterProfile?.name
                        ? requesterProfile.name.charAt(0).toUpperCase()
                        : "C"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate text-gray-700 dark:text-gray-300 font-medium hover:underline">
                    {requesterProfile?.name
                      ? requesterProfile.name.split(" ")[0]
                      : "Solicitante"}
                  </span>
                </Link>
                {currentNeed.createdAt && !Number.isNaN(new Date(currentNeed.createdAt).getTime()) && (
                  <div className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{formatDateTime(currentNeed.createdAt)}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="secondary" className="text-xs">
                  {currentNeed.category}
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {currentNeed.city}
                </Badge>
                {currentNeed.distance !== undefined && currentNeed.distance !== Number.POSITIVE_INFINITY && (
                  <Badge
                    variant="outline"
                    className="bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs"
                  >
                    📍 {formatDistance(currentNeed.distance)}
                  </Badge>
                )}
                <Badge className={`${getStatusBadgeClass(currentNeed.status)} text-xs`}>
                  {getNeedStatusLabel(currentNeed.status)}
                </Badge>
              </div>

              <div className="pt-1">
                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                  {currentNeed.description || "Nenhuma descrição fornecida."}
                </p>
              </div>

              <div className="space-y-2 pt-2">
                {email && !isRequester && currentNeed.status === "aberto" && !hasShownInterest && (
                  <Button
                    className="w-full bg-blue-500 text-white hover:bg-blue-600 h-9"
                    size="sm"
                    onClick={() => {
                      // Abrir o InterestDialog que tem validações de telefone e créditos
                      setShowInterestDialog(true)
                    }}
                    disabled={isSendingInterest}
                  >
                    {isSendingInterest ? "Enviando..." : "Tenho Interesse"}
                  </Button>
                )}

                {showPublishedGuide ? (
                  <Button
                    className="h-12 w-full bg-blue-600 text-base font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
                    onClick={onClose}
                  >
                    Entendi, ver meus pedidos
                  </Button>
                ) : email &&
                  (isChatPrimaryAction ? (
                    <Button
                      className="h-12 w-full gap-2 bg-blue-600 text-base font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
                      onClick={() => setSelectedNeedForChatManagement(currentNeed)}
                    >
                      <MessageSquare className="h-5 w-5" />
                      {chatButtonLabel}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="w-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-900 border-blue-200 dark:border-blue-800 h-9"
                      size="sm"
                      onClick={() => setSelectedNeedForChatManagement(currentNeed)}
                    >
                      <MessageSquare className="h-4 w-4 mr-2" /> Abrir Chat
                    </Button>
                  ))}
                {email && !isRequester && hasShownInterest && currentNeed.status === "aberto" && (
                  <p className="text-center text-xs text-muted-foreground">
                    Envie sua proposta e converse com o solicitante pelo chat.
                  </p>
                )}
              </div>

              {isRequester && currentNeed.status === "aberto" && <StaleNeedBanner needId={currentNeed.id} />}

              {/* Only show "Marcar como Concluído" after requester accepts the final proposal */}
              {isRequester && (
                <div className="pt-3 border-t dark:border-gray-700 space-y-2">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    Propostas Recebidas ({proposals.filter((p) => p.type !== "interest_only").length})
                  </h3>
                  {isLoadingProposals ? (
                    <p className="text-gray-500 dark:text-gray-400 text-xs">Carregando...</p>
                  ) : proposals.filter((p) => p.type !== "interest_only").length === 0 ? (
                    <p className="text-gray-500 dark:text-gray-400 text-xs">Nenhuma proposta recebida.</p>
                  ) : (
                    <div className="space-y-2">
                      {proposals
                        .filter((p) => p.type !== "interest_only")
                        .map((proposal) => {
                          const proposalEmail = proposal.professional_email ?? ""
                          const professionalName =
                            professionalProfiles[proposalEmail]?.fullName || proposalEmail.split("@")[0] || "Profissional"
                          const professionalPhoto = professionalProfiles[proposalEmail]?.photoUrl
                          const professionalRating = professionalProfiles[proposalEmail]?.rating || 0

                          const firstName = professionalName.split(" ")[0]

                          const isProfessionalAcceptedVisit =
                            proposal.type === "visit_proposal" &&
                            proposal.status === "accepted_by_professional" &&
                            proposal.professional_email !== email

                          if (isProfessionalAcceptedVisit && currentNeed.status === "aceito") {
                            return (
                              <div
                                key={proposal.id}
                                className="p-3 bg-green-50 dark:bg-green-900/20 rounded border border-green-200 dark:border-green-800 space-y-3"
                              >
                                <div className="flex items-center gap-2 text-green-700 dark:text-green-500">
                                  <CheckCircle className="h-4 w-4" />
                                  <span className="font-semibold text-sm">
                                    Profissional aceitou fazer o serviço após visita
                                  </span>
                                </div>

                                {proposal.bid_amount && (
                                  <div className="p-3 bg-white dark:bg-gray-800 rounded space-y-2">
                                    <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
                                      Resumo de Valores:
                                    </p>
                                    <div className="flex flex-col gap-1 text-xs">
                                      <div className="flex justify-between font-bold">
                                        <span className="text-gray-700 dark:text-gray-300">Valor combinado:</span>
                                        <span className="text-blue-600 dark:text-blue-400">
                                          {formatCurrency(proposal.bid_amount)}
                                        </span>
                                      </div>
                                      <p className="text-gray-600 dark:text-gray-400">Pago diretamente ao profissional.</p>
                                    </div>
                                  </div>
                                )}

                                <p className="text-xs text-gray-600 dark:text-gray-400">
                                  Deseja aceitar esta proposta e iniciar o serviço?
                                </p>

                                <div className="flex gap-2">
                                  <Button
                                    onClick={() => handleAcceptProposal(proposal.id)}
                                    disabled={acceptingProposalId === proposal.id}
                                    className="flex-1 bg-green-600 hover:bg-green-700 text-white h-10 text-sm"
                                    size="sm"
                                  >
                                    {acceptingProposalId === proposal.id ? "Aceitando..." : "Aceitar Proposta"}
                                  </Button>
                                  <Button
                                    onClick={() => handleDeclineProposal(proposal.id)}
                                    variant="outline"
                                    className="flex-1 border-red-500 dark:border-red-600 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 h-10 text-sm"
                                    size="sm"
                                  >
                                    Recusar Proposta
                                  </Button>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <div
                              key={proposal.id}
                              className="border dark:border-gray-700 rounded p-2.5 bg-white dark:bg-gray-800 space-y-1.5 shadow-sm"
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex items-center gap-2">
                                  <Avatar className="h-8 w-8">
                                    <AvatarImage src={professionalPhoto || "/placeholder.svg"} />
                                    <AvatarFallback>
                                      <User className="h-4 w-4" />
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="flex flex-col">
                                    <span className="font-medium text-xs truncate">{firstName}</span>
                                    {professionalRating > 0 ? (
                                      <div className="flex items-center gap-1 text-xs">
                                        <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                                        <span className="font-medium text-gray-700 dark:text-gray-300">
                                          {professionalRating.toFixed(1)}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-muted-foreground dark:text-gray-500">
                                        Sem avaliações
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <Badge
                                  variant={
                                    proposal.status === "accepted_by_requester"
                                      ? "secondary"
                                      : proposal.status === "accepted_by_professional"
                                        ? "default"
                                        : proposal.status === "declined_by_professional" ||
                                            proposal.status === "declined_by_requester"
                                          ? "destructive"
                                          : proposal.status === "cancelled"
                                            ? "outline"
                                            : "secondary"
                                  }
                                  className="text-xs"
                                >
                                  {proposal.status === "accepted_by_requester" && proposal.type === "visit_proposal"
                                    ? "Aguardando visita"
                                    : proposal.status === "accepted_by_professional"
                                      ? "Aceita pelo profissional"
                                      : proposal.status === "declined_by_professional" ||
                                          proposal.status === "declined_by_requester"
                                        ? "Recusada"
                                        : proposal.status === "cancelled"
                                          ? "Cancelada"
                                          : proposal.status === "accepted_by_requester"
                                            ? "Aceita"
                                            : "Pendente"}
                                </Badge>
                              </div>

                              {proposal.bid_amount && (
                                <div className="flex flex-col gap-1 text-xs bg-gray-50 dark:bg-gray-700 p-2 rounded">
                                  <div className="flex justify-between font-semibold">
                                    <span className="text-gray-700 dark:text-gray-300">Valor combinado:</span>
                                    <span className="text-blue-600 dark:text-blue-400">
                                      {formatCurrency(proposal.bid_amount)}
                                    </span>
                                  </div>
                                  <p className="text-gray-600 dark:text-gray-400">Pago diretamente ao profissional.</p>
                                </div>
                              )}

                              {proposal.message && (
                                <div className="p-1.5 bg-gray-50 dark:bg-gray-700 rounded text-xs italic">
                                  {proposal.message}
                                </div>
                              )}

                              {proposal.status !== "accepted_by_requester" &&
                                proposal.status !== "declined_by_professional" &&
                                proposal.status !== "declined_by_requester" &&
                                currentNeed.status === "aberto" && (
                                  <div className="flex gap-1.5 pt-1">
                                    {proposal.reconfirm_requested_at ? (
                                      <p className="flex-1 self-center text-xs text-muted-foreground">
                                        Aguardando o profissional confirmar que continua interessado.
                                      </p>
                                    ) : (
                                      <Button
                                        onClick={() => handleAcceptProposal(proposal.id)}
                                        disabled={acceptingProposalId === proposal.id}
                                        className="flex-1 bg-blue-600 hover:bg-blue-700 h-8 text-xs"
                                        size="sm"
                                      >
                                        {acceptingProposalId === proposal.id ? "Aceitando..." : "Aceitar"}
                                      </Button>
                                    )}
                                    <Button
                                      onClick={() => handleDeclineProposal(proposal.id)}
                                      variant="outline"
                                      className="flex-1 border-red-500 dark:border-red-600 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 h-8 text-xs"
                                      size="sm"
                                    >
                                      Recusar
                                    </Button>
                                  </div>
                                )}
                            </div>
                          )
                        })}
                    </div>
                  )}
                </div>
              )}

              {canRespondToVisit && (
                <div className="p-3 border-t dark:border-gray-700 bg-yellow-50 dark:bg-yellow-900/20">
                  {!showVisitResponse ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-amber-700 dark:text-amber-500">
                        <AlertCircle className="h-4 w-4" />
                        <span className="font-semibold text-sm">Responder após visita</span>
                      </div>
                      <p className="text-xs text-gray-700 dark:text-gray-300">
                        Após avaliar o serviço no local, você pode aceitar ou recusar a execução.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          onClick={() => {
                            setVisitResponseType("accept")
                            setShowVisitResponse(true)
                          }}
                          className="flex-1 bg-green-600 hover:bg-green-700 text-white h-9 text-sm"
                          size="sm"
                        >
                          <ThumbsUp className="h-4 w-4 mr-1" />
                          Aceitar Serviço
                        </Button>
                        <Button
                          onClick={() => {
                            setVisitResponseType("decline")
                            setShowVisitResponse(true)
                          }}
                          variant="outline"
                          className="flex-1 border-red-500 dark:border-red-600 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 h-9 text-sm"
                          size="sm"
                        >
                          <ThumbsDown className="h-4 w-4 mr-1" />
                          Recusar Serviço
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        {visitResponseType === "accept"
                          ? "Confirmar que vai executar o serviço?"
                          : "Confirmar que não vai executar o serviço?"}
                      </p>

                      {visitResponseType === "accept" && (
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-gray-700 dark:text-gray-300">
                            Valor da proposta (mínimo R$ 50,00):
                          </label>
                          <input
                            type="number"
                            min="50"
                            step="0.01"
                            placeholder="Ex: 150.00"
                            value={visitBidAmount}
                            onChange={(e) => setVisitBidAmount(e.target.value)}
                            className="w-full px-3 py-2 text-sm border rounded dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
                          />
                          {visitBidAmount && Number(visitBidAmount) >= 50 && (
                            <div className="p-2 bg-blue-50 dark:bg-blue-950 rounded flex flex-col gap-1 text-xs">
                              <div className="flex justify-between font-semibold">
                                <span>Valor da sua proposta:</span>
                                <span className="text-blue-600 dark:text-blue-400">
                                  {formatCurrency(Number(visitBidAmount))}
                                </span>
                              </div>
                              <p className="text-gray-600 dark:text-gray-400">O cliente paga diretamente a você.</p>
                            </div>
                          )}
                        </div>
                      )}

                      <Textarea
                        placeholder={
                          visitResponseType === "accept"
                            ? "Mensagem opcional: ex. 'Serviço avaliado, posso executar conforme combinado.'"
                            : "Motivo da recusa (opcional)"
                        }
                        value={visitResponseMessage}
                        onChange={(e) => setVisitResponseMessage(e.target.value)}
                        rows={2}
                        className="text-xs dark:bg-gray-800 dark:border-gray-600"
                      />
                      <div className="flex gap-2">
                        <Button
                          onClick={() => handleProfessionalVisitResponse(visitResponseType === "accept")}
                          disabled={
                            isRespondingToVisit ||
                            (visitResponseType === "accept" && (!visitBidAmount || Number(visitBidAmount) < 50))
                          }
                          className={
                            visitResponseType === "accept"
                              ? "flex-1 bg-green-600 hover:bg-green-700 text-white h-8 text-xs"
                              : "flex-1 bg-red-600 hover:bg-red-700 text-white h-8 text-xs"
                          }
                          size="sm"
                        >
                          {isRespondingToVisit ? "Enviando..." : "Confirmar"}
                        </Button>
                        <Button
                          onClick={() => {
                            setShowVisitResponse(false)
                            setVisitResponseMessage("")
                            setVisitResponseType(null)
                            setVisitBidAmount("")
                          }}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                          size="sm"
                        >
                          Voltar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isAwaitingReview && (
                <div className="flex flex-col gap-2 p-3 border-t dark:border-gray-700 bg-amber-50 dark:bg-gray-900/50">
                  <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
                    O profissional marcou este serviço como concluído. Avalie o serviço ou informe se ele não foi feito.
                  </p>
                  {!showNotDoneConfirmation ? (
                    <div className="flex gap-2">
                      <Button
                        onClick={handleRateClick}
                        className="flex-1 bg-yellow-500 hover:bg-yellow-600 text-white h-9"
                        size="sm"
                      >
                        <Star className="h-4 w-4 mr-2 fill-current" />
                        Avaliar serviço
                      </Button>
                      <Button
                        onClick={() => setShowNotDoneConfirmation(true)}
                        variant="outline"
                        className="flex-1 border-red-500 text-red-600 h-9 dark:text-red-400"
                        size="sm"
                      >
                        <Ban className="h-4 w-4 mr-2" />
                        Não foi feito
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs text-gray-600 dark:text-gray-400">
                        Isso conta como avaliação de 1 estrela para o profissional. Conte o que aconteceu (opcional):
                      </p>
                      <Textarea
                        placeholder="O que aconteceu?"
                        value={notDoneDetails}
                        onChange={(e) => setNotDoneDetails(e.target.value)}
                        maxLength={500}
                        className="min-h-16 text-sm"
                        aria-label="Detalhes de serviço não realizado"
                      />
                      <div className="flex gap-2">
                        <Button
                          onClick={handleReportNotDone}
                          disabled={isUpdatingStatus}
                          className="flex-1 bg-red-600 hover:bg-red-700 text-white h-8 text-xs"
                          size="sm"
                        >
                          {isUpdatingStatus ? "Enviando..." : "Confirmar"}
                        </Button>
                        <Button
                          onClick={() => setShowNotDoneConfirmation(false)}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300"
                          size="sm"
                        >
                          Voltar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canProfessionalMarkCompleted && (
                <div className="p-3 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
                  {!showConfirmation ? (
                    <Button
                      onClick={() => setShowConfirmation(true)}
                      className="w-full bg-green-600 hover:bg-green-700 text-white h-9"
                      size="sm"
                    >
                      <CheckCircle className="h-4 w-4 mr-2" />
                      Marcar como Concluído
                    </Button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-600 dark:text-gray-400">
                        Confirmar conclusão? Sua vaga de serviço simultâneo é liberada e o cliente será avisado para
                        avaliar.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          onClick={handleMarkAsCompleted}
                          disabled={isUpdatingStatus}
                          className="flex-1 bg-green-600 hover:bg-green-700 text-white h-8 text-xs"
                          size="sm"
                        >
                          {isUpdatingStatus ? "Confirmando..." : "Sim"}
                        </Button>
                        <Button
                          onClick={() => setShowConfirmation(false)}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                          size="sm"
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canRate && acceptedProposal && (
                <div className="p-3 border-t dark:border-gray-700 bg-blue-50 dark:bg-gray-900/50">
                  <Button
                    onClick={handleRateClick}
                    className="w-full bg-yellow-500 hover:bg-yellow-600 text-white h-9"
                    size="sm"
                  >
                    <Star className="h-4 w-4 mr-2 fill-current" />
                    Avaliar Profissional
                  </Button>
                </div>
              )}

              {canRateRequester && (
                <div className="flex flex-col gap-2 p-3 border-t dark:border-gray-700 bg-blue-50 dark:bg-gray-900/50">
                  <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
                    Como foi atender este cliente? Sua avaliação ajuda outros profissionais.
                  </p>
                  <Button
                    onClick={handleRateClick}
                    className="w-full bg-yellow-500 hover:bg-yellow-600 text-white h-9"
                    size="sm"
                  >
                    <Star className="h-4 w-4 mr-2 fill-current" />
                    Avaliar Cliente
                  </Button>
                </div>
              )}

              {canProfessionalCancel && (
                <div className="p-3 border-t dark:border-gray-700 bg-orange-50 dark:bg-gray-900/50">
                  {!showProfessionalCancelConfirmation ? (
                    <Button
                      onClick={() => setShowProfessionalCancelConfirmation(true)}
                      variant="outline"
                      className="w-full border-orange-500 text-orange-600 hover:bg-orange-50 h-9"
                      size="sm"
                    >
                      <Ban className="h-4 w-4 mr-2" />
                      Cancelar Serviço
                    </Button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-600 dark:text-gray-400">Informe o motivo do cancelamento:</p>
                      <Textarea
                        placeholder="Motivo do cancelamento"
                        value={professionalCancelReason}
                        onChange={(e) => setProfessionalCancelReason(e.target.value)}
                        rows={2}
                        className="text-xs"
                      />
                      <div className="flex gap-2">
                        <Button
                          onClick={handleProfessionalCancelService}
                          disabled={isCancelingByProfessional}
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white h-8 text-xs"
                          size="sm"
                        >
                          {isCancelingByProfessional ? "Cancelando..." : "Confirmar"}
                        </Button>
                        <Button
                          onClick={() => {
                            setShowProfessionalCancelConfirmation(false)
                            setProfessionalCancelReason("")
                          }}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                          size="sm"
                        >
                          Voltar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canCancelExecution && (
                <div className="p-3 border-t dark:border-gray-700 bg-orange-50 dark:bg-gray-900/50">
                  {!showExecutionCancel ? (
                    <Button
                      onClick={() => setShowExecutionCancel(true)}
                      variant="outline"
                      className="w-full border-orange-500 text-orange-600 hover:bg-orange-50 dark:hover:bg-gray-800 h-9"
                      size="sm"
                    >
                      <Ban className="h-4 w-4 mr-2" />
                      Cancelar execução
                    </Button>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <label htmlFor="execution-cancel-reason" className="text-xs text-gray-600 dark:text-gray-400">
                        Por que você quer cancelar a execução com este profissional? O pedido volta a ficar disponível
                        para os outros profissionais interessados.
                      </label>
                      <Textarea
                        id="execution-cancel-reason"
                        placeholder="Ex.: o profissional não compareceu no horário combinado"
                        value={executionCancelReason}
                        onChange={(e) => {
                          setExecutionCancelReason(e.target.value)
                          setExecutionCancelError(null)
                        }}
                        rows={3}
                        maxLength={500}
                        className="text-xs"
                      />
                      {executionCancelError && (
                        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                          {executionCancelError}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <Button
                          onClick={handleCancelExecution}
                          disabled={isCancellingExecution || executionCancelReason.trim().length < 10}
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white h-8 text-xs"
                          size="sm"
                        >
                          {isCancellingExecution ? "Cancelando..." : "Confirmar"}
                        </Button>
                        <Button
                          onClick={() => {
                            setShowExecutionCancel(false)
                            setExecutionCancelReason("")
                            setExecutionCancelError(null)
                          }}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                          size="sm"
                        >
                          Voltar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canCancelService && (
                <div className="p-3 border-t dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
                  {!showCancelConfirmation ? (
                    <Button
                      onClick={() => setShowCancelConfirmation(true)}
                      variant="destructive"
                      className="w-full bg-red-600 hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800 text-white border-0 h-9 shadow-sm"
                      size="sm"
                    >
                      <XCircle className="h-4 w-4 mr-2" />
                      Cancelar solicitação
                    </Button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-600 dark:text-gray-400">
                        Cancelar a solicitação inteira? O pedido sai das buscas e não será reaberto.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          onClick={handleCancelService}
                          disabled={isUpdatingStatus}
                          className="flex-1 bg-red-600 hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800 text-white h-8 text-xs"
                          size="sm"
                        >
                          {isUpdatingStatus ? "Cancelando..." : "Sim"}
                        </Button>
                        <Button
                          onClick={() => setShowCancelConfirmation(false)}
                          variant="outline"
                          className="flex-1 h-8 text-xs dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                          size="sm"
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {selectedNeedForChatManagement && email && (
        <ChatManagementDialog
          need={selectedNeedForChatManagement}
          isOpen={!!selectedNeedForChatManagement}
          onClose={() => {
            setSelectedNeedForChatManagement(null)
            void fetchProposals()
          }}
          currentUserEmail={email}
          onChatActionSuccess={() => {
            setSelectedNeedForChatManagement(null)
            onStatusUpdate?.()
          }}
        />
      )}

      {selectedProfessionalChat && email && (
        <ChatDialog
          need={currentNeed}
          isOpen={!!selectedProfessionalChat}
          onClose={() => setSelectedProfessionalChat(null)}
          currentUserEmail={email}
          chatThreadId={selectedProfessionalChat.chatThreadId}
          onNeedCancelled={() => {
            onStatusUpdate?.()
            onClose()
          }}
        />
      )}

      {selectedImage && (
        <ImageViewerDialog
          isOpen={!!selectedImage}
          onClose={() => setSelectedImage(null)}
          imageUrl={selectedImage.url}
          alt={selectedImage.alt}
        />
      )}

      {showInterestDialog && email && !authLoading && (
        <InterestDialog
          need={currentNeed}
          isOpen={showInterestDialog}
          onClose={() => setShowInterestDialog(false)}
          currentUserEmail={email}
          onActionSuccess={() => {
            setShowInterestDialog(false)
            fetchProposals()
            onStatusUpdate?.()
          }}
        />
      )}

      {showEditDialog && (
        <EditNeedDialog
          need={currentNeed}
          isOpen={showEditDialog}
          onClose={() => setShowEditDialog(false)}
          onSuccess={() => {
            fetchProposals()
            onStatusUpdate?.()
          }}
        />
      )}

      {showRatingDialog && professionalToRate && (
        <RatingDialog
          isOpen={showRatingDialog}
          onClose={() => {
            setShowRatingDialog(false)
            setProfessionalToRate(null)
          }}
          ratedUserEmail={professionalToRate}
          ratedRole={isRequester ? "professional" : "requester"}
          needId={currentNeed.id}
          onSuccess={handleRatingSuccess}
        />
      )}
    </>
  )
}

export { NeedDetailsDialog }
