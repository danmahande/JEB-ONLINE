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
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react"

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, variant = "default", ...props }) {
        const duration = variant === "notice" || variant === "destructive" ? 6000 : 4000
        const assertive = variant === "notice" || variant === "destructive"
        const Icon = variant === "success"
          ? CheckCircle2
          : variant === "notice"
            ? AlertTriangle
            : variant === "destructive"
              ? AlertCircle
              : Info
        const iconClasses = variant === "success"
          ? "bg-green-100 text-green-700"
          : variant === "notice"
            ? "bg-amber-100 text-amber-800"
            : variant === "destructive"
              ? "bg-red-100 text-red-700"
              : "bg-slate-100 text-ink"
        const progressClasses = variant === "success"
          ? "bg-green-600"
          : variant === "notice"
            ? "bg-amber-500"
            : variant === "destructive"
              ? "bg-red-500"
              : "bg-ink"

        return (
          <Toast key={id} variant={variant} duration={duration} type={assertive ? "foreground" : "background"} {...props}>
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${iconClasses}`} aria-hidden="true">
              <Icon className="size-5" />
            </span>
            <div className="grid min-w-0 gap-0.5">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
            <span
              className={`toast-progress absolute bottom-0 left-0 h-0.5 w-full origin-left ${progressClasses} group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:hidden`}
              style={{ animation: `toast-progress ${duration}ms linear forwards` }}
              aria-hidden="true"
            />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
