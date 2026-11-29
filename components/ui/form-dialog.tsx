"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export { useDialogDirty as useFormDirty } from "@/components/ui/dialog";

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  /**
   * The id of the record being edited, or null/undefined when adding. Combined
   * with `open` to key the inner form so all its controlled state re-seeds from
   * props whenever the dialog opens or the target record changes.
   */
  recordId?: string | null;
  /** `lg` widens the dialog for a two-column form (Item, Transport, Accommodation). Defaults to the standard width. */
  size?: "md" | "lg";
  /**
   * The form holds unsaved input (spec 2026-10-06 §M): an outside tap, Escape
   * or the X asks "Discard changes?" first; Cancel still discards. A form
   * inside can report this itself with `useFormDirty` instead.
   */
  isDirty?: boolean;
  children: React.ReactNode;
}

/**
 * Standard shell for an entity create/edit dialog: the Dialog + content frame,
 * a header/title, and the state-reset remount. Put a stateful inner `<XForm>`
 * (which reads its initial state from props) as the child; pair with
 * `useEntityForm` inside that form.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  recordId,
  size,
  isDirty = false,
  children,
}: FormDialogProps) {
  const formKey = open ? `${recordId ?? "new"}-open` : "closed";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size={size} isDirty={isDirty}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="contents" key={formKey}>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
