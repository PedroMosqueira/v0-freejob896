"use client"

import { formatTime } from "@/lib/format-date"

import type React from "react"

import { useState, useRef, useEffect, useCallback } from "react"
import { cn } from "@/lib/utils"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { MessageCircle } from "lucide-react"
import SendBidDialog from "@/components/send-bid-dialog"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Send, Loader2 } from "lucide-react"
import {
  addChatMessage,
  getChatThreadById,
  markChatAsRead,
  acceptProposal,
  declineProposal,
  getProfessionalChatAccess,
  type Need,
} from "@/lib/needs-store"
import type { ChatMessage } from "@/data/needs"
import { createClient } from "@/lib/supabase/client"
import { getUserNameByEmail } from "@/lib/format-user-name"
import { toast } from "@/components/ui/use-toast"
import { getUserProfile } from "@/lib/user-profile"
import { formatCurrency } from "@/lib/pricing"
import { dismissChatPush } from "@/lib/push-notifications-client"
import useSWR from "swr"
import { WithdrawInterestControl, chatAccessKey } from "@/components/withdraw-interest-control"
import { ServiceStillNeededDialog, useRequesterCancelState } from "@/components/service-still-needed-dialog"
import { getNeedCoverImage } from "@/lib/category-images"
import { INTEREST_AUTO_TEXT } from "@/lib/chat-auto-text"

const MESSAGES_PER_PAGE = 50

interface ChatDialogProps {
  need: Need
  isOpen: boolean
  onClose: () => void
  currentUserEmail: string
  chatThreadId: string
  /** Called when the requester cancels the request from the pre-chat confirmation. */
  onNeedCancelled?: () => void
}

/**
 * Before the requester sees any message, they confirm they still need the service. Confirming locks
 * cancellation for a while; cancelling here releases every professional's slot right away, since no
 * conversation has happened yet that could have prompted it.
 */
export default function ChatDialog(props: ChatDialogProps) {
  const { need, isOpen, onClose, currentUserEmail, onNeedCancelled } = props
  const isRequester =
    !!need.requesterEmail && need.requesterEmail.toLowerCase() === currentUserEmail.toLowerCase()
  const mayNeedConfirmation =
    isOpen && isRequester && (need.status === "aberto" || need.status === "visita-proposta")
  const { data, error, mutate } = useRequesterCancelState(need.id, mayNeedConfirmation)

  if (mayNeedConfirmation && !data && !error) {
    return (
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="flex items-center justify-center py-12 sm:max-w-md">
          <DialogTitle className="sr-only">Carregando chat</DialogTitle>
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        </DialogContent>
      </Dialog>
    )
  }

  if (mayNeedConfirmation && data?.needsConfirmation) {
    return (
      <ServiceStillNeededDialog
        need={need}
        currentUserEmail={currentUserEmail}
        onClose={onClose}
        onConfirmed={() => void mutate()}
        onCancelled={() => {
          onClose()
          onNeedCancelled?.()
        }}
      />
    )
  }

  return <ChatDialogContent {...props} />
}

function ChatDialogContent({ need, isOpen, onClose, currentUserEmail, chatThreadId }: ChatDialogProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [newMessage, setNewMessage] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasMoreMessages, setHasMoreMessages] = useState(true)
  const [totalMessagesLoaded, setTotalMessagesLoaded] = useState(0)
  const [userNames, setUserNames] = useState<Record<string, string>>({})
  const [otherUserProfile, setOtherUserProfile] = useState<{ fullName: string; photoUrl?: string } | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesStartRef = useRef<HTMLDivElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const channelRef = useRef<any>(null)
  const markAsReadTimeoutRef = useRef<NodeJS.Timeout>()
  const previousScrollHeightRef = useRef<number>(0)
  const scrollAreaViewportRef = useRef<HTMLDivElement>(null)
  const [showSendBidDialog, setShowSendBidDialog] = useState(false)
  const [chatThreadProfessionalEmail, setChatThreadProfessionalEmail] = useState<string | null>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" })
  }

  const loadMoreMessages = useCallback(async () => {
    if (isLoadingMore || !hasMoreMessages) return

    setIsLoadingMore(true)
    try {
      const currentChatThread = await getChatThreadById(chatThreadId, {
        limit: MESSAGES_PER_PAGE,
        offset: totalMessagesLoaded,
      })

      if (!currentChatThread || !currentChatThread.messages || currentChatThread.messages.length === 0) {
        setHasMoreMessages(false)
        return
      }

      const olderMessages = currentChatThread.messages

      if (olderMessages.length < MESSAGES_PER_PAGE) {
        setHasMoreMessages(false)
      }

      if (scrollAreaViewportRef.current) {
        previousScrollHeightRef.current = scrollAreaViewportRef.current.scrollHeight
      }

      setMessages((prev) => [...olderMessages, ...prev])
      setTotalMessagesLoaded((prev) => prev + olderMessages.length)

      setTimeout(() => {
        if (scrollAreaViewportRef.current) {
          const newScrollHeight = scrollAreaViewportRef.current.scrollHeight
          const scrollDiff = newScrollHeight - previousScrollHeightRef.current
          scrollAreaViewportRef.current.scrollTop = scrollDiff
        }
      }, 50)
    } catch (error) {
      console.error("Error loading more messages:", error)
    } finally {
      setIsLoadingMore(false)
    }
  }, [chatThreadId, totalMessagesLoaded, isLoadingMore, hasMoreMessages])

  useEffect(() => {
    const viewport = scrollAreaViewportRef.current
    if (!viewport) return

    const handleScroll = () => {
      if (viewport.scrollTop < 100 && !isLoadingMore && hasMoreMessages) {
        loadMoreMessages()
      }
    }

    viewport.addEventListener("scroll", handleScroll)
    return () => viewport.removeEventListener("scroll", handleScroll)
  }, [loadMoreMessages, isLoadingMore, hasMoreMessages])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  useEffect(() => {
    async function loadChatMessages() {
      setIsLoading(true)
      setHasMoreMessages(true)
      setTotalMessagesLoaded(0)

      try {
        const currentChatThread = await getChatThreadById(chatThreadId, {
          limit: MESSAGES_PER_PAGE,
          offset: 0,
        })

        if (!currentChatThread) {
          setMessages([])
          return
        }

        const loadedMessages = currentChatThread.messages || []
        setMessages(loadedMessages)
        setTotalMessagesLoaded(loadedMessages.length)

        if (loadedMessages.length < MESSAGES_PER_PAGE) {
          setHasMoreMessages(false)
        }

        if (markAsReadTimeoutRef.current) {
          clearTimeout(markAsReadTimeoutRef.current)
        }

        markAsReadTimeoutRef.current = setTimeout(async () => {
          await markChatAsRead(chatThreadId, currentUserEmail)
          dismissChatPush(need.id)
        }, 1000)

        setTimeout(scrollToBottom, 50)
      } catch (error) {
        console.error("Error loading messages:", error)
        setMessages([])
      } finally {
        setIsLoading(false)
      }
    }
    if (isOpen && chatThreadId) {
      loadChatMessages()
    }

    return () => {
      if (markAsReadTimeoutRef.current) {
        clearTimeout(markAsReadTimeoutRef.current)
      }
    }
  }, [isOpen, chatThreadId, currentUserEmail])

  useEffect(() => {
    if (!isOpen || !chatThreadId) return

    const supabase = createClient()

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }

    const channel = supabase
      .channel(`chat-${chatThreadId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_threads",
          filter: `id=eq.${chatThreadId}`,
        },
        async (payload: { new: Record<string, unknown> }) => {
          const newMessagesArray = (payload.new as any).messages_json
          if (newMessagesArray && Array.isArray(newMessagesArray)) {
            setMessages((prevMessages) => {
              const realPrevMessages = prevMessages.filter((m) => !m.id.startsWith("temp-"))

              if (newMessagesArray.length >= realPrevMessages.length) {
                return newMessagesArray
              }

              return prevMessages
            })

            if (markAsReadTimeoutRef.current) {
              clearTimeout(markAsReadTimeoutRef.current)
            }
            markAsReadTimeoutRef.current = setTimeout(async () => {
              await markChatAsRead(chatThreadId, currentUserEmail)
              dismissChatPush(need.id)
            }, 1000)

            setTimeout(scrollToBottom, 100)
          }
        },
      )
      .subscribe()

    channelRef.current = channel

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current)
        channelRef.current = null
      }
    }
  }, [isOpen, chatThreadId, currentUserEmail])

  useEffect(() => {
    async function loadUserNames() {
      const emails = Array.from(new Set(messages.map((m) => m.email).filter(Boolean))) as string[]
      const names: Record<string, string> = {}

      await Promise.all(
        emails.map(async (email) => {
          if (email && !userNames[email]) {
            const { firstName } = await getUserNameByEmail(email)
            names[email] = firstName
          }
        }),
      )

      if (Object.keys(names).length > 0) {
        setUserNames((prev) => ({ ...prev, ...names }))
      }
    }

    if (messages.length > 0) {
      loadUserNames()
    }
  }, [messages])

  const [threadInfoLoaded, setThreadInfoLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadThreadInfo() {
      if (!chatThreadId) return
      try {
        const thread = await getChatThreadById(chatThreadId)
        if (!cancelled && thread) setChatThreadProfessionalEmail(thread.professionalEmail)
      } finally {
        if (!cancelled) setThreadInfoLoaded(true)
      }
    }

    loadThreadInfo()
    return () => {
      cancelled = true
    }
  }, [chatThreadId])

  const isCurrentUserRequester =
    !!need.requesterEmail && need.requesterEmail.toLowerCase() === currentUserEmail.toLowerCase()
  // While a request is still open, need.professionalEmail is empty, so the thread says who the other side is.
  const otherUserEmail = isCurrentUserRequester
    ? chatThreadProfessionalEmail || need.professionalEmail
    : need.requesterEmail
  const otherUserRole = isCurrentUserRequester ? "Profissional" : "Solicitante"

  useEffect(() => {
    if (!isOpen) return
    if (!otherUserEmail) {
      if (threadInfoLoaded) setOtherUserProfile({ fullName: otherUserRole })
      return
    }

    let cancelled = false
    getUserProfile(otherUserEmail)
      .then((profile) => {
        if (cancelled) return
        setOtherUserProfile({ fullName: profile?.fullName || otherUserRole, photoUrl: profile?.photoUrl })
      })
      .catch((error) => {
        console.error("Error loading other user profile:", error)
        if (!cancelled) setOtherUserProfile({ fullName: otherUserRole })
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, otherUserEmail, otherUserRole, threadInfoLoaded])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedMessage = newMessage.trim()
    if (!trimmedMessage || isSending) return

    setNewMessage("")
    setIsSending(true)

    const optimisticMessage: ChatMessage = {
      id: `temp-${Date.now()}`,
      email: currentUserEmail,
      text: trimmedMessage,
      createdAt: new Date().toISOString(),
      type: "user",
    }

    setMessages((prev) => [...prev, optimisticMessage])
    setTimeout(scrollToBottom, 50)

    try {
      // addChatMessage notifies the other party (bell + push) on the server.
      await addChatMessage({
        chatThreadId: chatThreadId,
        email: currentUserEmail,
        text: trimmedMessage,
      })
    } catch (error) {
      console.error("Failed to send message:", error)
      setMessages((prev) => prev.filter((m) => m.id !== optimisticMessage.id))
      toast({
        title: "Erro ao enviar mensagem",
        description: "Não foi possível enviar a mensagem. Tente novamente.",
        variant: "destructive",
      })
      setNewMessage(trimmedMessage)
    } finally {
      setIsSending(false)
    }
  }

  const otherUserFirstName = otherUserProfile?.fullName ? otherUserProfile.fullName.split(" ")[0] : null

  const serviceImage = getNeedCoverImage(need)

  const isProfessional = chatThreadProfessionalEmail === currentUserEmail

  // The `need` prop can be stale (e.g. the requester just accepted), so the live status decides.
  const { data: chatAccess, mutate: refreshChatAccess } = useSWR(
    isProfessional ? chatAccessKey(need.id) : null,
    () => getProfessionalChatAccess(need.id),
    { refreshInterval: 20000, revalidateOnFocus: true },
  )
  const liveNeedStatus = chatAccess?.needStatus ?? need.status
  const watchesInterest = isProfessional && liveNeedStatus === "aberto"
  const isChatClosed = watchesInterest && chatAccess?.hasOpenInterest === false

  // Changes when a bid is sent, accepted, declined or cancelled.
  const bidStateSignature = messages.reduce(
    (acc, msg) => (msg.type === "bid" ? acc + 1 + (msg.metadata?.status === "pending" ? 0 : 1000) : acc),
    messages.length,
  )

  useEffect(() => {
    if (isProfessional) void refreshChatAccess()
  }, [bidStateSignature, isProfessional, refreshChatAccess])

  // One live bid at a time: a new bid is only allowed after the last one was declined or cancelled.
  const myBidStatuses = messages
    .filter((msg) => msg.type === "bid" && msg.email?.toLowerCase() === currentUserEmail?.toLowerCase())
    .map((msg) => msg.metadata?.status)
  const myBidState: "none" | "pending" | "accepted" = myBidStatuses.includes("accepted")
    ? "accepted"
    : myBidStatuses.includes("pending")
      ? "pending"
      : "none"

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-[425px] flex flex-col h-[80vh]">
          <DialogTitle className="sr-only">Chat com {otherUserFirstName ?? otherUserRole}</DialogTitle>
          <div className="flex items-start gap-3 pb-4 border-b">
            <Avatar className="h-12 w-12 flex-shrink-0">
              {serviceImage ? <AvatarImage src={serviceImage || "/placeholder.svg"} alt={need.title} /> : null}
              <AvatarFallback className="bg-muted">
                <MessageCircle className="h-6 w-6 text-muted-foreground" />
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                {otherUserFirstName ? (
                  <span className="text-base font-semibold">{otherUserFirstName}</span>
                ) : (
                  <span className="inline-block h-4 w-20 animate-pulse rounded bg-muted" aria-hidden="true" />
                )}
                <span className="text-muted-foreground text-sm">•</span>
                <span className="text-sm font-medium text-primary truncate">{need.title}</span>
              </div>
              <span className="text-xs text-muted-foreground">{otherUserRole}</span>
            </div>
          </div>
          <div className="flex-1 overflow-hidden">
            <div
              ref={scrollAreaViewportRef}
              className="h-full p-4 border rounded-md bg-gray-50 dark:bg-gray-900 overflow-y-auto scrollbar-thin"
              style={{
                scrollbarWidth: "thin",
                scrollbarColor: "rgb(209 213 219) transparent",
              }}
            >
              {isLoading ? (
                <p className="text-center text-gray-500 dark:text-gray-400">Carregando mensagens...</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {isLoadingMore && (
                    <div className="flex justify-center py-2">
                      <Loader2 className="h-5 w-5 animate-spin text-gray-500" />
                    </div>
                  )}
                  {hasMoreMessages && !isLoadingMore && messages.length >= MESSAGES_PER_PAGE && (
                    <div className="text-center text-xs text-gray-500 dark:text-gray-400 py-2">
                      Role para cima para carregar mensagens antigas
                    </div>
                  )}
                  <div ref={messagesStartRef} />
                  {messages.length === 0 ? (
                    <p className="text-center text-gray-500 dark:text-gray-400">
                      Nenhuma mensagem ainda. Comece a conversar!
                    </p>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={cn(
                          "flex flex-col rounded-lg max-w-[80%]",
                          msg.type === "system"
                            ? "bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200 self-center text-center text-sm italic p-2"
                            : msg.type === "bid"
                              ? "self-start w-full max-w-full"
                              : msg.email === currentUserEmail
                                ? "bg-blue-500 dark:bg-blue-600 text-white self-end p-2"
                                : "bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-100 self-start p-2",
                        )}
                      >
                        {msg.type === "bid" ? (
                          <div
                            className={cn(
                              "border-2 rounded-lg p-3",
                              msg.metadata?.status === "accepted"
                                ? "bg-green-50 dark:bg-green-950 border-green-300 dark:border-green-700"
                                : msg.metadata?.status === "declined" || msg.metadata?.status === "cancelled"
                                  ? "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 opacity-60"
                                  : "bg-white dark:bg-gray-800 border-blue-300 dark:border-blue-700",
                            )}
                          >
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-lg">💰</span>
                              <span className="font-semibold text-sm">
                                {msg.metadata?.status === "accepted"
                                  ? "Proposta Aceita!"
                                  : msg.metadata?.status === "declined"
                                    ? "Proposta Recusada"
                                    : msg.metadata?.status === "cancelled"
                                      ? "Proposta Cancelada"
                                      : "Proposta de Valor"}
                              </span>
                            </div>

                            {msg.metadata?.status !== "cancelled" && msg.metadata?.bidAmount && (
                              <>
                                <div className="space-y-2 mb-3">
                                  {msg.metadata.expenses && (
                                    <div className="flex flex-col gap-1 text-sm text-gray-600 dark:text-gray-400">
                                      <div className="flex justify-between">
                                        <span>Mão de obra:</span>
                                        <span>{formatCurrency(msg.metadata.serviceAmount ?? 0)}</span>
                                      </div>
                                      {msg.metadata.expenses.materials > 0 && (
                                        <div className="flex justify-between">
                                          <span>Materiais:</span>
                                          <span>{formatCurrency(msg.metadata.expenses.materials)}</span>
                                        </div>
                                      )}
                                      {msg.metadata.expenses.travel > 0 && (
                                        <div className="flex justify-between">
                                          <span>Deslocamento:</span>
                                          <span>{formatCurrency(msg.metadata.expenses.travel)}</span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between text-base font-bold">
                                    <span className="text-gray-700 dark:text-gray-300">
                                      {msg.metadata.expenses ? "Valor total:" : "Valor do serviço:"}
                                    </span>
                                    <span className="text-green-600 dark:text-green-400">
                                      {formatCurrency(msg.metadata.bidAmount)}
                                    </span>
                                  </div>
                                </div>

                                {msg.metadata?.status === "pending" && msg.email !== currentUserEmail && (
                                  <div className="flex gap-2">
                                    <Button
                                      size="sm"
                                      className="flex-1 bg-green-600 hover:bg-green-700"
                                      onClick={async () => {
                                        try {
                                          if (msg.metadata?.proposalId) {
                                            await acceptProposal(msg.metadata.proposalId, need.id, currentUserEmail)
                                            window.dispatchEvent(
                                              new CustomEvent("freejob:need-changed", { detail: { needId: need.id } }),
                                            )
                                            toast({
                                              title: "Proposta aceita!",
                                              description: "O serviço está pronto para ser executado.",
                                            })

                                            const updatedThread = await getChatThreadById(chatThreadId)
                                            if (updatedThread) {
                                              setMessages(updatedThread.messages || [])
                                            }
                                          }
                                        } catch (error) {
                                          console.error("Error accepting proposal:", error)
                                          toast({
                                            title: "Erro ao aceitar proposta",
                                            description:
                                              error instanceof Error && error.message
                                                ? error.message
                                                : "Tente novamente mais tarde.",
                                            variant: "destructive",
                                          })
                                        }
                                      }}
                                    >
                                      Aceitar
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="flex-1 border-red-500 text-red-600 hover:bg-red-50 bg-transparent"
                                      onClick={async () => {
                                        try {
                                          if (msg.metadata?.proposalId) {
                                            await declineProposal(msg.metadata.proposalId)
                                            window.dispatchEvent(
                                              new CustomEvent("freejob:need-changed", { detail: { needId: need.id } }),
                                            )
                                            toast({
                                              title: "Proposta recusada",
                                              description: "O profissional foi notificado.",
                                            })

                                            const updatedThread = await getChatThreadById(chatThreadId)
                                            if (updatedThread) {
                                              setMessages(updatedThread.messages || [])
                                            }
                                          }
                                        } catch (error) {
                                          console.error("Error declining proposal:", error)
                                          toast({
                                            title: "Erro ao recusar proposta",
                                            description: "Tente novamente mais tarde.",
                                            variant: "destructive",
                                          })
                                        }
                                      }}
                                    >
                                      Recusar
                                    </Button>
                                  </div>
                                )}

                                {msg.metadata?.status === "accepted" && (
                                  <div className="text-sm text-green-700 dark:text-green-300 font-medium">
                                    Serviço pronto para ser executado
                                  </div>
                                )}
                              </>
                            )}

                            <span className="text-xs text-gray-500 dark:text-gray-400 mt-2 block">
                              {formatTime(msg.createdAt)}
                            </span>
                          </div>
                        ) : (
                          <>
                            {msg.type === "user" && (
                              <span className="text-xs font-semibold mb-1">
                                {msg.email === currentUserEmail
                                  ? "Você"
                                  : userNames[msg.email || ""] || msg.email?.split("@")[0]}
                              </span>
                            )}
                            <p>
                              {msg.text?.trim() === INTEREST_AUTO_TEXT
                                ? isCurrentUserRequester
                                  ? "Um profissional manifestou interesse no seu pedido."
                                  : "Você manifestou interesse neste pedido."
                                : msg.text}
                            </p>
                            <span
                              className={cn(
                                "text-xs mt-1",
                                msg.email === currentUserEmail
                                  ? "text-blue-100 dark:text-blue-200"
                                  : "text-gray-500 dark:text-gray-400",
                              )}
                            >
                              {formatTime(msg.createdAt)}
                            </span>
                          </>
                        )}
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>
          </div>
          {isChatClosed && (
            <p className="mt-2 rounded-md border border-dashed px-3 py-2 text-center text-xs leading-relaxed text-muted-foreground">
              Você desistiu deste serviço. Manifeste interesse novamente no pedido para voltar a conversar.
            </p>
          )}
          {watchesInterest && !isChatClosed && (
            <div className="flex flex-col gap-2 pt-2">
              <Button
                onClick={() => setShowSendBidDialog(true)}
                className="w-full bg-green-600 hover:bg-green-700 text-white"
                size="sm"
                disabled={myBidState !== "none"}
              >
                {myBidState === "pending"
                  ? "Proposta enviada, aguardando resposta"
                  : myBidState === "accepted"
                    ? "Proposta aceita"
                    : "Enviar proposta"}
              </Button>
              <WithdrawInterestControl
                needId={need.id}
                revalidationKey={bidStateSignature}
              />
            </div>
          )}
          <form onSubmit={handleSendMessage} className="flex gap-2 pt-4">
            <Input
              placeholder={isChatClosed ? "Chat encerrado" : "Digite sua mensagem..."}
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              disabled={isSending || isChatClosed}
              aria-label="Mensagem"
            />
            <Button type="submit" disabled={isSending || isChatClosed}>
              <Send className="h-4 w-4" />
              <span className="sr-only">Enviar</span>
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {showSendBidDialog && (
        <SendBidDialog
          need={need}
          isOpen={showSendBidDialog}
          onClose={() => setShowSendBidDialog(false)}
          currentUserEmail={currentUserEmail}
          onSuccess={() => {
            setShowSendBidDialog(false)
            void refreshChatAccess()
          }}
        />
      )}
    </>
  )
}
