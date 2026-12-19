import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-caption",
  {
    variants: {
      tone: {
        neutral: "bg-zinc-100 text-zinc-700",
        info: "bg-blue-50 text-blue-700",
        success: "bg-green-50 text-green-700",
        warning: "bg-amber-50 text-amber-800",
        critical: "bg-red-50 text-red-700",
        attention: "bg-violet-50 text-violet-700",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}

export { Badge, badgeVariants }
