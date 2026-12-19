import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-body font-bold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Primary: one per screen area.
        default: "bg-zinc-900 text-white hover:bg-zinc-800",
        // Secondary.
        outline: "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50",
        secondary: "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50",
        // Plain: icon buttons, low-emphasis actions.
        ghost: "font-normal text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
        destructive: "bg-red-700 text-white hover:bg-red-800",
        "destructive-ghost": "font-normal text-red-700 hover:bg-red-50",
        link: "h-auto px-0 font-normal text-zinc-900 underline underline-offset-2 hover:text-zinc-600",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2 text-caption [&_svg]:size-3.5",
        lg: "h-9 px-4",
        icon: "size-8",
        "icon-sm": "size-7 [&_svg]:size-3.5",
      },
    },
    compoundVariants: [{ variant: "link", class: "h-auto px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Shows a spinner and disables the button while a request runs. */
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={asChild ? undefined : disabled || loading}
        {...props}
      >
        {asChild ? children : (
          <>
            {loading && <Loader2 className="animate-spin" />}
            {children}
          </>
        )}
      </Comp>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
