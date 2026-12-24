"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

const Avatar = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", className)}
      {...props}
    />
  ),
)
Avatar.displayName = "Avatar"

type LoadStatus = "loading" | "loaded" | "error"

// The image stays hidden until it actually loads, so a missing or broken URL never shows alt text and the fallback underneath remains visible.
const AvatarImage = React.forwardRef<HTMLImageElement, React.ImgHTMLAttributes<HTMLImageElement>>(
  ({ className, src, onLoad, onError, ...props }, ref) => {
    const [status, setStatus] = React.useState<LoadStatus>("loading")
    const innerRef = React.useRef<HTMLImageElement | null>(null)
    const validSrc = typeof src === "string" && src.trim() !== "" && !src.endsWith("/placeholder.svg") ? src : null

    React.useEffect(() => {
      setStatus("loading")
      const img = innerRef.current
      if (img?.complete) setStatus(img.naturalWidth > 0 ? "loaded" : "error")
    }, [validSrc])

    const setRefs = (node: HTMLImageElement | null) => {
      innerRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    }

    if (!validSrc || status === "error") return null

    return (
      <img
        ref={setRefs}
        src={validSrc}
        className={cn(
          "absolute inset-0 z-10 aspect-square h-full w-full object-cover",
          status !== "loaded" && "invisible",
          className,
        )}
        onLoad={(e) => {
          setStatus("loaded")
          onLoad?.(e)
        }}
        onError={(e) => {
          setStatus("error")
          onError?.(e)
        }}
        {...props}
      />
    )
  },
)
AvatarImage.displayName = "AvatarImage"

const AvatarFallback = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex h-full w-full items-center justify-center rounded-full bg-muted text-muted-foreground",
        className,
      )}
      {...props}
    />
  ),
)
AvatarFallback.displayName = "AvatarFallback"

export { Avatar, AvatarImage, AvatarFallback }
