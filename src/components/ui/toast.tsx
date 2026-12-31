"use client"

import * as React from "react"
import * as ToastPrimitives from "@radix-ui/react-toast"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const ToastProvider = ToastPrimitives.Provider

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Viewport
    ref={ref}
    className={cn(
      /* Same seat as before — top of the screen, below the sticky header,
         never near the bottom cart bar. Phones: full width with 12px side
         margins (the corner close button must never leave the screen);
         from 640px a 360px column at the top right. */
      "fixed left-3 right-3 top-[calc(var(--header-height,68px)+8px+env(safe-area-inset-top))] z-[100] flex max-h-screen flex-col gap-2 sm:left-auto sm:right-3 sm:w-[360px]",
      className
    )}
    {...props}
  />
))
ToastViewport.displayName = ToastPrimitives.Viewport.displayName

/* Soft tinted cards: icon left, text right, 20px radius, 16px padding
   (a little extra on the right), a 1px tinted border and a soft colored
   glow instead of a grey shadow. The card itself never clips — the corner
   close button and the timer line's wrapper do their own rounding.
   .ms-toast is the reduced-motion hook: the arbitrary data-[state=open]
   animate utility outranks motion-reduce:animate-none in the utilities
   layer, so the slide is killed from globals.css's media block instead. */
const toastVariants = cva(
  "ms-toast group pointer-events-auto relative flex w-full items-center gap-3.5 rounded-[20px] border p-4 pr-5 text-ink transition-all duration-160 motion-reduce:animate-none data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=move]:transition-none data-[state=open]:animate-[toast-in_160ms_ease-out] data-[state=closed]:animate-[toast-out_160ms_ease-in] data-[swipe=end]:animate-[toast-out_160ms_ease-in]",
  {
    variants: {
      variant: {
        default: "border-[#BFDBFE] bg-[#EFF6FF] shadow-[0_14px_34px_-12px_rgba(37,99,235,0.40)]",
        success: "border-[#BBF7D0] bg-[#F0FDF4] shadow-[0_14px_34px_-12px_rgba(22,163,74,0.45)]",
        notice: "border-[#FDE68A] bg-[#FFFBEB] shadow-[0_14px_34px_-12px_rgba(217,119,6,0.40)]",
        destructive: "border-[#FECDD3] bg-[#FFF1F2] shadow-[0_14px_34px_-12px_rgba(225,29,72,0.40)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> &
  VariantProps<typeof toastVariants>
>(({ className, variant, duration, ...props }, ref) => {
  const resolvedDuration = duration ?? (variant === "notice" || variant === "destructive" ? 6000 : 4000)
  return (
    <ToastPrimitives.Root
      ref={ref}
      duration={resolvedDuration}
      className={cn(toastVariants({ variant }), className)}
      {...props}
    />
  )
})
Toast.displayName = ToastPrimitives.Root.displayName

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Action
    ref={ref}
    className={cn(
      "inline-flex h-8 shrink-0 items-center justify-center rounded-md border bg-transparent px-3 text-sm font-medium transition-colors hover:bg-secondary focus:outline-none focus:ring-1 focus:ring-ring disabled:pointer-events-none disabled:opacity-50 group-[.destructive]:border-muted/40 group-[.destructive]:hover:border-destructive/30 group-[.destructive]:hover:bg-destructive group-[.destructive]:hover:text-destructive-foreground group-[.destructive]:focus:ring-destructive",
      className
    )}
    {...props}
  />
))
ToastAction.displayName = ToastPrimitives.Action.displayName

/* The corner close button: a small ink circle with a white X sitting
   about 8px outside the card's top-right corner. Its visible 24px body
   hides a 44px tap area (a transparent ::after extending 10px on each
   side) — the viewport's 12px side margin keeps even that on screen. */
const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Close
    ref={ref}
    className={cn(
      "absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full bg-forest-deep text-white transition-colors hover:bg-ink-soft focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-deep after:absolute after:-inset-[10px] after:content-['']",
      className
    )}
    aria-label="Dismiss"
    toast-close=""
    {...props}
  >
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  </ToastPrimitives.Close>
))
ToastClose.displayName = ToastPrimitives.Close.displayName

/* Title 15px semibold; the state's dark shade is passed by the Toaster
   (toaster.tsx) — a title-only toast uses this exact same style. */
const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Title
    ref={ref}
    className={cn("text-[15px] font-semibold leading-5 text-ink", className)}
    {...props}
  />
))
ToastTitle.displayName = ToastPrimitives.Title.displayName

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Description
    ref={ref}
    className={cn("mt-0.5 text-sm leading-5 text-hush", className)}
    {...props}
  />
))
ToastDescription.displayName = ToastPrimitives.Description.displayName

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>

type ToastActionElement = React.ReactElement<typeof ToastAction>

export {
  type ToastProps,
  type ToastActionElement,
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastClose,
  ToastAction,
}
