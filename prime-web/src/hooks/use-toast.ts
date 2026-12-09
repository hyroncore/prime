"use client"

import type * as React from "react"
import { toastManager } from "@/components/ui/toast"

export type ToastProps = {
  title?: React.ReactNode
  description?: React.ReactNode
  variant?: "default" | "destructive"
  className?: string
  action?: React.ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

function toast(props: ToastProps) {
  return toastManager.add({
    title: typeof props.title === "string" ? props.title : undefined,
    description: typeof props.description === "string" ? props.description : undefined,
    type: props.variant === "destructive" ? "error" : "success",
  })
}

function useToast() {
  return {
    toast,
    dismiss: () => undefined,
  }
}

export { useToast, toast }
