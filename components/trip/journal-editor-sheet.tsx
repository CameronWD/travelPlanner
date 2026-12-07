"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { JournalEditor, type JournalEditorProps } from "@/components/trip/journal-editor";

export function JournalEditorSheet({
  open,
  onOpenChange,
  ...editor
}: Omit<JournalEditorProps, "framed" | "onPosted"> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-display text-[26px]">Your photo of the day</DialogTitle>
        </DialogHeader>
        <JournalEditor {...editor} framed={false} onPosted={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
