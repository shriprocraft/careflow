"use client";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
export function Modal({
  title,
  description,
  close,
  children,
  wide = false,
  locked = false,
}: {
  title: string;
  description?: string;
  close: () => void;
  children: React.ReactNode;
  wide?: boolean;
  locked?: boolean;
}) {
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(v) => {
        if (!v && !locked) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="overlay" />
        <DialogPrimitive.Content
          className={"dialog" + (wide ? " wide" : "")}
          {...(description ? {} : { "aria-describedby": undefined })}
          onPointerDownOutside={(e) => {
            if (locked) e.preventDefault();
          }}
        >
          <div className="dialog-top">
            <div>
              <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description>{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className="ghost-icon" aria-label="Close" disabled={locked}>
              <X size={20} />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
