import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { CircleAlert, Info, TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"

const bannerVariants = cva("flex w-full gap-2.5 rounded-lg border px-3 py-2.5 text-body", {
  variants: {
    tone: {
      info: "border-zinc-200 bg-white text-zinc-700",
      warning: "border-amber-200 bg-amber-50 text-amber-900",
      critical: "border-red-200 bg-red-50 text-red-900",
    },
  },
  defaultVariants: { tone: "info" },
})

const ICONS = { info: Info, warning: TriangleAlert, critical: CircleAlert } as const

/** A page-level message: an icon, an optional bold title, text, and optional actions. */
function Banner({ tone = "info", title, children, actions, className, icon = true }: {
  tone?: NonNullable<VariantProps<typeof bannerVariants>["tone"]>
  title?: React.ReactNode
  children?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  icon?: boolean
}) {
  const Icon = ICONS[tone]
  return (
    <div role={tone === "info" ? "status" : "alert"} className={cn(bannerVariants({ tone }), className)}>
      {icon && <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "info" ? "text-zinc-500" : tone === "warning" ? "text-amber-700" : "text-red-700")} />}
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div>{children}</div>}
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </div>
    </div>
  )
}

export { Banner }
