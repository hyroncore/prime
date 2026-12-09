import * as React from "react"
import { DirectionProvider as BaseUIDirectionProvider } from "@base-ui/react/direction-provider"

interface DirectionProps {
  direction?: "ltr" | "rtl"
  children: React.ReactNode
}

function DirectionProvider({ direction = "rtl", children }: DirectionProps) {
  return (
    <BaseUIDirectionProvider direction={direction}>{children}</BaseUIDirectionProvider>
  )
}

export { DirectionProvider }