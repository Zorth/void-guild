import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, onChange, onBlur, ...props }: React.ComponentProps<"input">) {
  // Controlled number inputs whose parent coerces "" to 0/NaN make the field impossible
  // to erase. Keep the raw text while typing and resync with the prop on blur.
  const [draft, setDraft] = React.useState<string | null>(null)
  const numberValue =
    type === "number" && props.value !== undefined ? String(props.value) : null
  const value =
    numberValue === null
      ? props.value
      : draft !== null && (draft === "" || Number(draft) === Number(numberValue))
        ? draft
        : numberValue

  return (
    <input
      type={type}
      {...props}
      value={value}
      onChange={(e) => {
        if (numberValue !== null) setDraft(e.target.value)
        onChange?.(e)
      }}
      onBlur={(e) => {
        if (draft !== null) setDraft(null)
        onBlur?.(e)
      }}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
    />
  )
}

export { Input }
