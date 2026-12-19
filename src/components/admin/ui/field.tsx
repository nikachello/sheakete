import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Label on top, then the control, then a hint or an error. */
export function Field({ label, hint, error, children, className, htmlFor, required }: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
  required?: boolean;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-body text-zinc-700">
          {label}
          {required && <span className="text-zinc-400"> (სავალდებულო)</span>}
        </label>
      )}
      {children}
      {error ? <div className="text-caption text-red-700">{error}</div> : hint ? <div className="text-caption text-zinc-500">{hint}</div> : null}
    </div>
  );
}

/** A native select styled like the inputs. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, Omit<React.ComponentProps<"select">, "size"> & { size?: "md" | "sm" }>(
  ({ className, children, size = "md", ...props }, ref) => (
    <div className={cn("relative w-full", className)}>
      <select
        ref={ref}
        className={cn(
          "w-full appearance-none rounded-lg border border-zinc-300 bg-white pl-2.5 pr-7 text-body text-zinc-900 transition-colors duration-100 focus-visible:outline-none focus-visible:border-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-900/15 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:opacity-60",
          size === "sm" ? "h-7" : "h-8"
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
    </div>
  )
);
NativeSelect.displayName = "NativeSelect";

/** A native checkbox with its label on the right. */
export function CheckboxLabel({ children, className, ...props }: React.ComponentProps<"input"> & { children: React.ReactNode }) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-body text-zinc-900 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50", className)}>
      <input type="checkbox" className="size-4 shrink-0 accent-zinc-900" {...props} />
      {children}
    </label>
  );
}
