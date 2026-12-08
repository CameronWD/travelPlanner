"use client";

import { Card } from "@/components/ui/card";
import { openFeedback } from "@/components/feedback/feedback-events";

export function FeedbackCard() {
  return (
    <button type="button" onClick={() => openFeedback()} className="block h-full w-full rounded-lg text-left">
      <Card interactive className="flex h-full flex-col gap-1 p-4">
        <span className="font-display text-title font-extrabold tracking-[-0.02em]">Feedback</span>
        <span className="text-meta font-semibold text-muted-foreground">Tell us what to fix or add</span>
      </Card>
    </button>
  );
}
