"use client"

import React from "react"
import type { ReactElement } from "react"
import { useState, useEffect, useCallback, useRef } from "react"
import { Globe, Loader2, MapPin } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { filterNeeds, getNeed, listChatThreadsForNeed, type Need, type NeedStatus } from "@/lib/needs-store"
import ChatDialog from "@/components/chat-dialog"
import { useToast } from "@/hooks/use-toast"
import { OPEN_NEED_EVENT, takePendingOpenNeed, type OpenNeedRequest } from "@/lib/open-need"
import { useAuth } from "@/hooks/use-auth"
import NeedDetailsDialog from "./need-details-dialog"
import { DialogErrorBoundary } from "./dialog-error-boundary"
import InterestDialog from "./interest-dialog"
import { ChatManagementDialog } from "./chat-management-dialog"
import { calculateDistance, formatDistance } from "@/lib/calculate-distance"
import { TravelEstimateBadge } from "@/components/travel-estimate-badge"
import { NearbyBar, type LocationState, type RadiusKm } from "./nearby-bar"
import { SearchRequestsSkeleton } from "./search-requests-skeleton"
import { FilterForm } from "./filter-form"
import { getNeedStatusLabel } from "@/data/needs"
import { getNeedCoverImage } from "@/lib/category-images"

interface SearchRequestsProps {
  initialShowMyRequests?: boolean
  initialShowMyProfessionalServices?: boolean
  showFilters?: boolean
  searchQuery?: string
  initialQuery?: string
  onShowFiltersChange?: (open: boolean) => void
  onViewChange?: (view: "procurar" | "minhas-solicitacoes" | "meus-servicos") => void
}

function SearchRequests({
  initialShowMyRequests = false,
  initialShowMyProfessionalServices = false,
  showFilters = false,
  searchQuery = "",
  initialQuery = "",
  onShowFiltersChange,
  onViewChange,
}: SearchRequestsProps): ReactElement {
  const { email } = useAuth()

  const [query, setQuery] = useState(initialQuery)
  const [category, setCategory] = useState("all")
  const [city, setCity] = useState("")
  const [status, setStatus] = useState("all")
  const [showMyRequests, setShowMyRequests] = useState(initialShowMyRequests)
  const [showMyProfessionalServices, setShowMyProfessionalServices] = useState(initialShowMyProfessionalServices)
  const [searchResults, setSearchResults] = useState<Need[]>([])
  const [isSearching, setIsSearching] = useState(false)

  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const observerTarget = useRef<HTMLDivElement>(null)

  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false)

  const [selectedNeedForDetails, setSelectedNeedForDetails] = useState<Need | null>(null)
  const [selectedNeedForInterest, setSelectedNeedForInterest] = useState<Need | null>(null)
  const [selectedNeedForChatManagement, setSelectedNeedForChatManagement] = useState<Need | null>(null)
  const [openingNeed, setOpeningNeed] = useState(false)
  const [chatTarget, setChatTarget] = useState<{ need: Need; threadId: string } | null>(null)
  const [highlightedNeedId, setHighlightedNeedId] = useState<string | null>(null)
  const [justPublishedNeedId, setJustPublishedNeedId] = useState<string | null>(null)
  const { toast } = useToast()

  const [userProfiles, setUserProfiles] = useState<Record<string, string>>({})

  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null)
  const [isGettingLocation, setIsGettingLocation] = useState(false)
  const [userCity, setUserCity] = useState<string>("")
  const [locationAttempted, setLocationAttempted] = useState(false)
  const [locationState, setLocationState] = useState<LocationState>("locating")
  const [radiusKm, setRadiusKm] = useState<RadiusKm>(50)
  const [remoteOnly, setRemoteOnly] = useState(false)

  const [selectedImage, setSelectedImage] = useState<{ url: string; alt: string } | null>(null)

  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchQuery)

  const getTitle = () => {
    if (showMyRequests) return "Minhas Solicitações"
    if (showMyProfessionalServices) return "Meus Interesses"
    return "Serviços Disponíveis"
  }

  const switchView = (view: "procurar" | "minhas-solicitacoes" | "meus-servicos") => {
    if (onViewChange) {
      onViewChange(view)
      return
    }
    setShowMyRequests(view === "minhas-solicitacoes")
    setShowMyProfessionalServices(view === "meus-servicos")
  }

  const performSearch = useCallback(
    async (isLoadMore = false, silent = false) => {
      if (silent) {
        // Background refresh: no spinners, keep pagination and already loaded pages.
      } else if (!isLoadMore) {
        setIsSearching(true)
      } else {
        setIsLoadingMore(true)
      }

      const searchTerm = debouncedSearchQuery || query
      const currentPage = isLoadMore ? page : 0
      const limit = silent ? (page + 1) * 20 : 20

      try {
        let fetchedNeeds: Need[]

        if (showMyRequests && email) {
          fetchedNeeds = await filterNeeds({
            q: searchTerm,
            cidade: city,
            categoria: category === "all" ? undefined : category,
            status: status === "all" ? undefined : status,
            requesterEmail: email,
            limit,
            offset: currentPage * limit,
          })
        } else if (showMyProfessionalServices && email) {
          fetchedNeeds = await filterNeeds({
            q: searchTerm,
            cidade: city,
            categoria: category === "all" ? undefined : category,
            status: status === "all" ? undefined : status,
            professionalEmail: email,
            limit,
            offset: currentPage * limit,
          })
        } else {
          fetchedNeeds = await filterNeeds({
            q: searchTerm,
            cidade: city,
            categoria: category === "all" ? undefined : category,
            status: "aberto",
            limit,
            offset: currentPage * limit,
            near: userLocation ? { ...userLocation, radiusKm } : undefined,
            remoteOnly,
          })
        }

        if (userLocation) {
          fetchedNeeds = fetchedNeeds.map((need) => {
            if (need.latitude && need.longitude) {
              const distance = calculateDistance(
                userLocation.latitude,
                userLocation.longitude,
                need.latitude,
                need.longitude,
              )
              return { ...need, distance }
            }
            return need
          })
        }

        if (silent) {
          const sorted = fetchedNeeds.sort(
            (a, b) => (a.distance ?? Number.POSITIVE_INFINITY) - (b.distance ?? Number.POSITIVE_INFINITY),
          )
          setSearchResults(sorted)
          const byId = new Map(sorted.map((need) => [need.id, need]))
          const sync = (current: Need | null) => (current && byId.get(current.id)) || current
          setSelectedNeedForDetails(sync)
          setSelectedNeedForInterest(sync)
          setSelectedNeedForChatManagement(sync)
          return
        }

        if (isLoadMore) {
          setSearchResults((prev) => {
            const combined = [...prev, ...fetchedNeeds]
            return combined.sort((a, b) => {
              const distA = a.distance ?? Number.POSITIVE_INFINITY
              const distB = b.distance ?? Number.POSITIVE_INFINITY
              return distA - distB
            })
          })
        } else {
          const sorted = fetchedNeeds.sort((a, b) => {
            const distA = a.distance ?? Number.POSITIVE_INFINITY
            const distB = b.distance ?? Number.POSITIVE_INFINITY
            return distA - distB
          })
          setSearchResults(sorted)
        }

        if (!isLoadMore) {
          setPage(0)
        }
        setHasMore(fetchedNeeds.length === limit)
      } catch (error) {
        console.error("Erro ao buscar pedidos:", error)
        if (!isLoadMore && !silent) {
          setSearchResults([])
        }
      } finally {
        if (silent) {
          // Nothing to reset.
        } else if (!isLoadMore) {
          setIsSearching(false)
        } else {
          setIsLoadingMore(false)
        }
      }
    },
    [
      query,
      category,
      city,
      status,
      showMyRequests,
      showMyProfessionalServices,
      email,
      debouncedSearchQuery,
      page,
      userLocation,
      radiusKm,
      remoteOnly,
    ],
  )

  const handleSearch = useCallback(() => {
    // Implement search logic here
  }, [])

  // Legacy rows may still carry English status values.
  const getStatusBadgeClass = useCallback((status: NeedStatus | (string & {})) => {
    switch (status) {
      case "aberto":
        return "bg-green-500 text-white"
      case "open":
        return "bg-green-500 text-white"
      case "visita-proposta":
        return "bg-yellow-500 text-white"
      case "pending":
        return "bg-yellow-500 text-white"
      case "aceito":
        return "bg-blue-500 text-white"
      case "accepted":
        return "bg-blue-500 text-white"
      case "concluido":
        return "bg-purple-500 text-white"
      case "completed":
        return "bg-purple-500 text-white"
      case "aguardando_avaliacao":
        return "bg-amber-500 text-white"
      case "nao_realizado":
      case "cancelado":
        return "bg-red-500 text-white"
      case "cancelled":
        return "bg-red-500 text-white"
      default:
        return "bg-gray-500 text-white"
    }
  }, [])

  const handleActionSuccess = useCallback(() => {
    // Implement action success logic here
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    setPage(0)
    setHasMore(true)
    performSearch(false)
  }, [debouncedSearchQuery, showMyRequests, showMyProfessionalServices])

  useEffect(() => {
    setPage(0)
    setHasMore(true)
    performSearch(false)
  }, [query, category, city, status])

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore && !isSearching) {
          setPage((prev) => prev + 1)
        }
      },
      { threshold: 0.1 },
    )

    const currentTarget = observerTarget.current
    if (currentTarget) {
      observer.observe(currentTarget)
    }

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget)
      }
    }
  }, [hasMore, isLoadingMore, isSearching])

  useEffect(() => {
    if (page > 0) {
      performSearch(true)
    }
  }, [page])

  // Keep cards in sync with changes made by the other side (acceptance, status, new requests).
  const performSearchRef = useRef(performSearch)
  performSearchRef.current = performSearch
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void performSearchRef.current(false, true)
    }
    const interval = setInterval(refresh, 20000)
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("focus", refresh)
    window.addEventListener("new-notification", refresh)
    window.addEventListener("freejob:need-changed", refresh)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("focus", refresh)
      window.removeEventListener("new-notification", refresh)
      window.removeEventListener("freejob:need-changed", refresh)
    }
  }, [])

  const requestLocation = useCallback(() => {
    setLocationAttempted(true)

    if (!navigator.geolocation) {
      setLocationState("unavailable")
      return
    }

    setIsGettingLocation(true)
    setLocationState("locating")

    // Don't hold the list hostage while the browser decides; a late fix still applies below.
    const fallbackTimer = setTimeout(() => {
      setIsGettingLocation(false)
      setLocationState((current) => (current === "locating" ? "unavailable" : current))
    }, 3000)

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        clearTimeout(fallbackTimer)
        const { latitude, longitude } = position.coords
        setUserLocation({ latitude, longitude })
        setLocationState("granted")
        setIsGettingLocation(false)

        try {
          const response = await fetch(`/api/geocode?q=${latitude},${longitude}&reverse=true`)
          const data = await response.json()
          if (data.address) {
            setUserCity(data.address.city || data.address.town || data.address.village || "")
          }
        } catch (error) {
          console.error("Error getting user city:", error)
        }
      },
      (error) => {
        clearTimeout(fallbackTimer)
        setLocationState(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable")
        setIsGettingLocation(false)
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      },
    )
  }, [])

  useEffect(() => {
    if (!locationAttempted) requestLocation()
  }, [locationAttempted, requestLocation])

  const handleRadiusChange = useCallback((radius: RadiusKm) => {
    setPage(0)
    setHasMore(true)
    setRadiusKm(radius)
  }, [])

  const handleRemoteOnlyChange = useCallback((value: boolean) => {
    setPage(0)
    setHasMore(true)
    setRemoteOnly(value)
  }, [])

  useEffect(() => {
    if (!isGettingLocation && locationAttempted) {
      performSearch()
    }
  }, [isGettingLocation, locationAttempted, performSearch])

  useEffect(() => {
    setIsMobileFilterOpen(showFilters)
  }, [showFilters])

  const handleFilterOpenChange = useCallback(
    (open: boolean) => {
      setIsMobileFilterOpen(open)
      onShowFiltersChange?.(open)
    },
    [onShowFiltersChange],
  )

  const emailRef = useRef(email)
  emailRef.current = email

  useEffect(() => {
    let latestRequest = 0

    const openRequest = async (request: OpenNeedRequest) => {
      const requestNumber = ++latestRequest
      setSelectedNeedForDetails(null)
      setChatTarget(null)
      setOpeningNeed(true)
      try {
        const need = await getNeed(request.needId)
        if (requestNumber !== latestRequest) return
        if (!need) {
          toast({ title: "Pedido não encontrado", description: "Ele pode ter sido removido.", variant: "destructive" })
          return
        }

        if (request.chat && emailRef.current) {
          const threads = await listChatThreadsForNeed(request.needId).catch(() => [])
          if (requestNumber !== latestRequest) return
          const thread = threads[0]
          if (thread) {
            setChatTarget({
              need: { ...need, professionalEmail: need.professionalEmail || thread.professionalEmail },
              threadId: thread.id,
            })
            return
          }
        }

        setJustPublishedNeedId(request.justPublished ? need.id : null)
        setSelectedNeedForDetails(need)
        if (request.highlight) {
          setHighlightedNeedId(need.id)
          setTimeout(() => setHighlightedNeedId((current) => (current === need.id ? null : current)), 6000)
        }
      } catch (error) {
        console.error("Error opening need:", error)
        toast({ title: "Não foi possível abrir o pedido", description: "Tente novamente.", variant: "destructive" })
      } finally {
        if (requestNumber === latestRequest) setOpeningNeed(false)
      }
    }

    const handleOpenNeed = () => {
      const request = takePendingOpenNeed()
      if (request) void openRequest(request)
    }

    handleOpenNeed()
    window.addEventListener(OPEN_NEED_EVENT, handleOpenNeed)
    return () => {
      window.removeEventListener(OPEN_NEED_EVENT, handleOpenNeed)
    }
  }, [toast])

  // Mirrors the open request in the URL so it can be shared and reopened.
  const selectedNeedId = selectedNeedForDetails?.id ?? null
  const urlNeedIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!onViewChange || selectedNeedId === urlNeedIdRef.current) return
    const url = new URL(window.location.href)
    if (selectedNeedId) {
      url.searchParams.set("pedido", selectedNeedId)
      url.searchParams.delete("chat")
    } else if (url.searchParams.get("pedido") === urlNeedIdRef.current) {
      // Only clears a ?pedido this list wrote, never one still waiting to be opened.
      url.searchParams.delete("pedido")
      url.searchParams.delete("chat")
    }
    urlNeedIdRef.current = selectedNeedId
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
  }, [selectedNeedId, onViewChange])

  const isNearbyMode = !!userLocation && !showMyRequests && !showMyProfessionalServices

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <h1 className={onViewChange ? "sr-only" : "text-2xl font-bold"}>{getTitle()}</h1>
        <div className="hidden md:flex gap-2">
          <button
            onClick={() => switchView("procurar")}
            className={`px-4 py-2 rounded-md font-medium transition-colors ${
              !showMyRequests && !showMyProfessionalServices
                ? "bg-blue-600 text-white"
                : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => switchView("minhas-solicitacoes")}
            className={`px-4 py-2 rounded-md font-medium transition-colors ${
              showMyRequests
                ? "bg-blue-600 text-white"
                : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
            }`}
          >
            Minhas Solicitações
          </button>
          <button
            onClick={() => switchView("meus-servicos")}
            className={`px-4 py-2 rounded-md font-medium transition-colors ${
              showMyProfessionalServices
                ? "bg-blue-600 text-white"
                : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
            }`}
          >
            Meus Interesses
          </button>
        </div>
      </div>

      {!showMyRequests && !showMyProfessionalServices && (
        <NearbyBar
          locationState={locationState}
          radiusKm={radiusKm}
          remoteOnly={remoteOnly}
          city={userCity}
          location={userLocation}
          onRadiusChange={handleRadiusChange}
          onRemoteOnlyChange={handleRemoteOnlyChange}
          onRequestLocation={requestLocation}
        />
      )}

      <div className="flex gap-6">
        <div className="flex-1 grid gap-4 sm:gap-6">
          {/* Mobile Filter Sheet */}
          <Sheet open={isMobileFilterOpen} onOpenChange={handleFilterOpenChange}>
            <SheetContent side="left" className="w-[300px] sm:w-[400px] p-0">
              <SheetHeader className="px-4 py-3 border-b">
                <SheetTitle className="text-lg">Filtros</SheetTitle>
              </SheetHeader>
              <div className="py-4 overflow-y-auto max-h-[calc(100vh-80px)]">
                <FilterForm
                  query={query}
                  setQuery={setQuery}
                  city={city}
                  setCity={setCity}
                  status={status}
                  setStatus={setStatus}
                  hideStatus={!showMyRequests && !showMyProfessionalServices}
                  category={category}
                  setCategory={setCategory}
                  onSubmit={handleSearch}
                />
              </div>
            </SheetContent>
          </Sheet>

          {isSearching && searchResults.length === 0 ? (
            <SearchRequestsSkeleton />
          ) : searchResults.length === 0 ? (
            <p className="text-center text-muted-foreground">
              {remoteOnly && !showMyRequests && !showMyProfessionalServices
                ? "Nenhum serviço remoto encontrado."
                : isNearbyMode
                ? `Nenhum serviço encontrado em até ${radiusKm} km de você.${radiusKm < 100 ? " Tente aumentar a distância." : ""}`
                : "Nenhum serviço encontrado."}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3">
                {searchResults.map((need: any) => {
                  const hasProposedInterest =
                    email && need.proposals
                      ? need.proposals.some(
                          (p: any) =>
                            p.professionalEmail === email &&
                            (p.status === "interested" ||
                              p.status === "pending" ||
                              p.status === "accepted_by_requester"),
                        )
                      : false

                  const isRequesterOfNeed = email === need.requesterEmail

                  const isInSameCity =
                    userCity && need.neighborhood
                      ? `${need.neighborhood} - ${need.city}`
                      : `${need.city}${need.state ? ` - ${need.state}` : ""}`

                  const displayImage = getNeedCoverImage(need)

                  return (
                    <React.Fragment key={need.id}>
                      <Card
                        className={`group relative overflow-hidden shadow-md hover:shadow-2xl transition-all duration-500 ease-out cursor-pointer dark:bg-gray-800 dark:border-gray-700 rounded-none border aspect-square p-[1px] ${
                          highlightedNeedId === need.id ? "ring-4 ring-blue-500 ring-offset-2 z-10" : ""
                        }`}
                        onClick={() => setSelectedNeedForDetails(need)}
                      >
                        <div className="relative w-full h-full">
                          <img
                            src={displayImage || "/placeholder.svg"}
                            alt={`Imagem do serviço ${need.title}`}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                          />

                          {need.isRemote && (
                            <span className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-600/90 px-2.5 py-1 text-xs font-bold text-white shadow-lg backdrop-blur-sm">
                              <Globe className="h-3 w-3" aria-hidden="true" />
                              Remoto
                            </span>
                          )}

                          {need.distance !== undefined &&
                            need.distance !== null &&
                            need.distance !== Number.POSITIVE_INFINITY &&
                            !isNaN(need.distance) && (
                              <div className="absolute top-2 right-2 z-10 flex flex-col items-end gap-1">
                                <span className="text-white font-bold text-xs whitespace-nowrap bg-blue-500/90 backdrop-blur-sm px-2.5 py-1 rounded-full shadow-lg border border-blue-400/50">
                                  ⚡ {formatDistance(need.distance)}
                                </span>
                                {!need.isRemote && <TravelEstimateBadge distanceKm={need.distance} />}
                              </div>
                            )}

                          <div className="absolute -bottom-px -left-px -right-px bg-gradient-to-t from-gray-900/95 via-gray-800/85 to-transparent dark:from-gray-950/98 dark:via-gray-900/90 backdrop-blur-[2px] flex flex-col gap-1 z-20 px-2 pt-6 pb-2">
                            <h3 className="font-semibold text-sm text-white line-clamp-1">{need.title}</h3>
                            <p className="flex items-center gap-1 text-[11px] text-gray-200">
                              <MapPin className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
                              <span className="line-clamp-1">
                                {need.isRemote ? "Online" : isInSameCity}
                                {need.category ? ` · ${need.category}` : ""}
                              </span>
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] ${getStatusBadgeClass(need.status)}`}>
                                {getNeedStatusLabel(need.status)}
                              </span>
                              {hasProposedInterest && (
                                <span className="text-green-400 font-semibold text-[10px]">Interesse enviado</span>
                              )}
                            </div>
                            {need.description && (
                              <p className="hidden text-[12px] text-gray-200 line-clamp-2 md:group-hover:block">
                                {need.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </Card>
                    </React.Fragment>
                  )
                })}
              </div>

              {hasMore && (
                <div ref={observerTarget} className="flex justify-center py-8">
                  {isLoadingMore && (
                    <div className="flex items-center gap-2 text-gray-600">
                      <div className="h-5 w-5 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin"></div>
                      <span className="text-sm">Carregando mais serviços...</span>
                    </div>
                  )}
                </div>
              )}

              {!hasMore && searchResults.length > 0 && (
                <p className="text-center text-gray-500 text-sm py-4">Você chegou ao fim da lista</p>
              )}
            </>
          )}

          {selectedNeedForDetails && (
            <DialogErrorBoundary
              key={selectedNeedForDetails.id}
              onClose={() => {
                setSelectedNeedForDetails(null)
                setJustPublishedNeedId(null)
              }}
            >
              <NeedDetailsDialog
                need={selectedNeedForDetails}
                isOpen={!!selectedNeedForDetails}
                onClose={() => {
                  setSelectedNeedForDetails(null)
                  setJustPublishedNeedId(null)
                }}
                onStatusUpdate={performSearch}
                justPublished={justPublishedNeedId === selectedNeedForDetails.id}
              />
            </DialogErrorBoundary>
          )}

          <Dialog open={openingNeed} onOpenChange={(open) => !open && setOpeningNeed(false)}>
            <DialogContent className="flex flex-col items-center justify-center gap-3 py-12 sm:max-w-sm">
              <DialogTitle className="sr-only">Abrindo pedido</DialogTitle>
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground" role="status">
                Abrindo...
              </p>
            </DialogContent>
          </Dialog>

          {chatTarget && email && (
            <ChatDialog
              need={chatTarget.need}
              isOpen
              onClose={() => setChatTarget(null)}
              currentUserEmail={email}
              chatThreadId={chatTarget.threadId}
              onNeedCancelled={() => void performSearch(false, true)}
            />
          )}

          {selectedNeedForInterest && email && (
            <InterestDialog
              need={selectedNeedForInterest}
              isOpen={!!selectedNeedForInterest}
              onClose={() => setSelectedNeedForInterest(null)}
              currentUserEmail={email}
              onActionSuccess={handleActionSuccess}
            />
          )}

          {selectedNeedForChatManagement && email && (
            <ChatManagementDialog
              need={selectedNeedForChatManagement}
              isOpen={!!selectedNeedForChatManagement}
              onClose={() => setSelectedNeedForChatManagement(null)}
              currentUserEmail={email}
              onChatActionSuccess={handleActionSuccess}
            />
          )}
        </div>
      </div>

      {selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setSelectedImage(null)}
        >
          <img
            src={selectedImage.url || "/placeholder.svg"}
            alt={selectedImage.alt}
            className="max-w-full max-h-full object-contain"
          />
        </div>
      )}
    </div>
  )
}

export default SearchRequests
