"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Pill button: 2px outline + hard offset shadow that collapses on press.
 * One `primary` per screen (ink with a coral shadow). API unchanged from the previous version,
 * plus `accent` and `dashed` variants.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap border-2 border-border font-extrabold outline-none transition-[transform,box-shadow,background-color,color] duration-fast ease-pop disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "pressable bg-primary text-primary-foreground shadow-pop shadow-pop-coral hover:shadow-pop",
        secondary: "pressable bg-card text-foreground shadow-hard-1 hover:shadow-hard-2",
        accent: "pressable bg-coral text-on-accent shadow-hard-1 hover:shadow-hard-2",
        outline: "bg-transparent text-foreground hover:bg-muted",
        ghost: "border-transparent bg-transparent text-foreground hover:bg-muted active:translate-x-0.5 active:translate-y-0.5",
        dashed: "border-dashed border-border-soft bg-transparent text-muted-foreground hover:border-border hover:text-foreground",
        destructive: "pressable bg-destructive text-destructive-foreground shadow-hard-1",
      },
      size: {
        sm: "h-9 px-3.5 text-meta [&_svg]:size-4",
        md: "h-11 px-4.5 text-meta [&_svg]:size-4",
        lg: "h-13 px-5.5 text-body [&_svg]:size-5",
        icon: "size-11 rounded-md [&_svg]:size-5",
        "icon-sm": "size-8 rounded-md before:absolute before:-inset-1.5 before:content-[''] [&_svg]:size-4",
      },
      shape: {
        default: "rounded-full",
        pill: "rounded-full",
        square: "rounded-md",
      },
    },
    defaultVariants: { variant: "primary", size: "md", shape: "default" },
  },
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render via Radix Slot so the variant styles apply to the child element. */
  asChild?: boolean;
  /** Show a spinner and disable interaction. */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, shape, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const showSpinner = loading && !asChild;
    const inertWhenAsChild = loading && asChild;
    const content = asChild ? (
      children
    ) : (
      <>
        {showSpinner && (
          <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
            <Loader2 className="animate-spin" data-testid="button-spinner" />
          </span>
        )}
        {/* The wrapper keeps its own box (`inline-flex items-center gap-[inherit]`,
            matching the button variants' gap, and reaching a caller's own
            `className="gap-1"` etc. via CSS `gap: inherit`) so `opacity-0`
            actually applies — `display: contents` has no box, so opacity on
            it has no effect. `visibility: hidden` was rejected because it
            strips the label from the accessible name while loading. */}
        <span className={cn("inline-flex items-center gap-[inherit]", showSpinner && "opacity-0")}>{children}</span>
      </>
    );
    return (
      <Comp
        ref={ref}
        className={cn(
          buttonVariants({ variant, size, shape }),
          "relative",
          (size === "icon" || size === "icon-sm") && "rounded-md",
          inertWhenAsChild && "pointer-events-none opacity-45",
          className,
        )}
        disabled={asChild ? undefined : (loading || disabled)}
        aria-disabled={inertWhenAsChild || undefined}
        aria-busy={loading || undefined}
        data-loading={loading || undefined}
        {...props}
      >
        {content}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button };
