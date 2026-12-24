"use client"

import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

/* Soft tinted toast cards: a 44px round gradient disc with a white glyph
   on the left, the text on the right, a corner close button and a timer
   line along the bottom. The glyphs are drawn inline (no new dependency):
   a smiling face for success, a sad face for destructive, an "i" for
   information and an "!" for notice. The icon is aria-hidden — the title
   text and the colors carry the meaning. */

type ToastVariant = "default" | "success" | "notice" | "destructive"

/* Title colors — the dark shade of each state. */
const TITLE_COLORS: Record<ToastVariant, string> = {
  default: "text-[#1E40AF]",
  success: "text-[#166534]",
  notice: "text-[#92400E]",
  destructive: "text-[#9F1239]",
}

/* Timer line — the state's gradient, the same pair the icon disc uses. */
const PROGRESS_GRADIENTS: Record<ToastVariant, string> = {
  default: "bg-[linear-gradient(90deg,#60A5FA,#2563EB)]",
  success: "bg-[linear-gradient(90deg,#4ADE80,#16A34A)]",
  notice: "bg-[linear-gradient(90deg,#FBBF24,#D97706)]",
  destructive: "bg-[linear-gradient(90deg,#FB7185,#E11D48)]",
}

const ICON_GRADIENTS: Record<ToastVariant, [string, string]> = {
  default: ["#60A5FA", "#2563EB"],
  success: ["#4ADE80", "#16A34A"],
  notice: ["#FBBF24", "#D97706"],
  destructive: ["#FB7185", "#E11D48"],
}

function ToastIcon({ variant, uid }: { variant: ToastVariant; uid: string }) {
  const [from, to] = ICON_GRADIENTS[variant]
  const gradientId = `toast-grad-${uid}`
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <circle cx="22" cy="22" r="22" fill={`url(#${gradientId})`} />
      {variant === "success" && (
        /* smiling face — two eyes, mouth curving up */
        <g>
          <circle cx="15" cy="17" r="2.4" fill="#fff" />
          <circle cx="29" cy="17" r="2.4" fill="#fff" />
          <path d="M14 27c2.3 3 4.9 4.5 8 4.5s5.7-1.5 8-4.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}
      {variant === "destructive" && (
        /* sad face — mouth curving down */
        <g>
          <circle cx="15" cy="17" r="2.4" fill="#fff" />
          <circle cx="29" cy="17" r="2.4" fill="#fff" />
          <path d="M14 31c2.3-3 4.9-4.5 8-4.5s5.7 1.5 8 4.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}
      {variant === "default" && (
        /* information "i" */
        <g stroke="#fff" strokeWidth="3.4" strokeLinecap="round">
          <circle cx="22" cy="13" r="2.4" fill="#fff" stroke="none" />
          <path d="M22 20.5V31" />
        </g>
      )}
      {variant === "notice" && (
        /* exclamation mark */
        <g stroke="#fff" strokeWidth="3.4" strokeLinecap="round">
          <path d="M22 12v15" />
          <circle cx="22" cy="33" r="2.4" fill="#fff" stroke="none" />
        </g>
      )}
    </svg>
  )
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, variant = "default", ...props }) {
        const resolvedVariant = variant as ToastVariant
        const duration = resolvedVariant === "notice" || resolvedVariant === "destructive" ? 6000 : 4000
        const assertive = resolvedVariant === "notice" || resolvedVariant === "destructive"

        return (
          <Toast key={id} variant={resolvedVariant} duration={duration} type={assertive ? "foreground" : "background"} {...props}>
            <ToastIcon variant={resolvedVariant} uid={id} />
            <div className="grid min-w-0 gap-0.5">
              {title && <ToastTitle className={TITLE_COLORS[resolvedVariant]}>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
            {/* Timer line in its own clipping wrapper: the close button
                overflows the card, so the card itself must not clip. The
                wrapper owns the card's bottom rounding; hidden for
                reduced-motion users via the .toast-progress rule in
                globals.css (and the Tailwind class here). */}
            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 h-5 overflow-hidden rounded-b-[20px]"
              aria-hidden="true"
            >
              <span
                className={`toast-progress absolute bottom-0 left-0 block h-0.5 w-full origin-left ${PROGRESS_GRADIENTS[resolvedVariant]} group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:hidden`}
                style={{ animation: `toast-progress ${duration}ms linear forwards` }}
              />
            </span>
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
