"use client"

export const OPEN_NEED_EVENT = "openNeed"

export interface OpenNeedRequest {
  needId: string
  /** Opens the conversation for this request instead of the request details. */
  chat?: boolean
  /** Scrolls the list to the card and highlights it. */
  highlight?: boolean
  /** The requester just published it, so the details explain what happens next. */
  justPublished?: boolean
}

// The list that opens requests may not be mounted yet (e.g. on the request form tab), so the latest request waits here.
let pendingRequest: OpenNeedRequest | null = null

export function requestOpenNeed(request: OpenNeedRequest) {
  pendingRequest = request
  window.dispatchEvent(new CustomEvent(OPEN_NEED_EVENT, { detail: request }))
}

export function takePendingOpenNeed(): OpenNeedRequest | null {
  const request = pendingRequest
  pendingRequest = null
  return request
}
