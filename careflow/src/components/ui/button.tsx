import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const variants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-[14px] font-semibold transition disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-[17px]",
  {
    variants: {
      variant: {
        default: "bg-black text-white hover:bg-neutral-800",
        outline: "bg-white border border-neutral-200 hover:bg-neutral-50",
        ghost: "hover:bg-neutral-100 text-neutral-700",
        danger: "bg-[#9c3327] text-white hover:bg-[#79281e]",
      },
      size: { default: "h-11 px-[18px]", sm: "h-9 px-3 text-[13px]", icon: "size-10" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(variants({ variant, size, className }))} {...props} />;
}
