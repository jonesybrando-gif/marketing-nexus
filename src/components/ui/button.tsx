import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

const buttonVariants = cva(
  // One look for every action (UX refinement Phase A, brief section 18):
  // - default (primary): the brand fill with dark text, semibold. One per area.
  // - outline (secondary): white with a firm edge, so it still reads as a button.
  // - ghost (tertiary): text only, for Cancel, Clear, low-stakes actions.
  // - link: an inline text action in the accent text colour.
  // - destructive: red fill, white text, for irreversible actions after a confirmation.
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-brand font-semibold text-brand-ink shadow-[inset_0_-1px_0_rgb(0_0_0/0.1)] hover:bg-brand-hover",
        outline: "border border-border-strong bg-surface text-text shadow-[0_1px_1px_rgb(24_24_27/0.04)] hover:border-text-3/60 hover:bg-surface-2",
        ghost: "text-text-2 hover:bg-surface-2 hover:text-text",
        link: "h-auto px-0 text-brand-text underline-offset-4 hover:underline",
        destructive: "bg-critical font-semibold text-white hover:bg-critical-ink",
      },
      size: { default: "h-9 px-4", sm: "h-8 px-3 text-xs", lg: "h-10 px-6", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };
