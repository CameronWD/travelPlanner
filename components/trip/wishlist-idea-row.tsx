"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { CATEGORIES, categoryClasses } from "@/lib/categories";
import { CATEGORY_ICON } from "@/lib/category-icons";
import { VoteControl, type VoteView } from "./vote-control";
import type { ItemCardItem } from "./item-card";

const CATEGORIES_BY_VALUE = new Map<string, (typeof CATEGORIES)[number]>(CATEGORIES.map((c) => [c.value, c]));

export interface WishlistIdeaRowProps {
  tripId: string;
  idea: ItemCardItem;
  nearLabel: string | null;
  votes: VoteView[];
  currentUserId?: string;
  onOpen(idea: ItemCardItem): void;
}

export function WishlistIdeaRow({ tripId, idea, nearLabel, votes, currentUserId, onOpen }: WishlistIdeaRowProps) {
  const meta = CATEGORIES_BY_VALUE.get(idea.category);
  const Icon = meta ? CATEGORY_ICON[meta.icon] : undefined;
  return (
    <div className="flex flex-col gap-2.5 rounded-[16px] border-2 border-border bg-card px-3 py-2.5">
      <button
        type="button"
        aria-label={`Open ${idea.title}`}
        onClick={() => onOpen(idea)}
        className="flex min-h-11 w-full items-center gap-3 text-left"
      >
        <span
          aria-hidden="true"
          className={cn("grid size-10 shrink-0 place-items-center rounded-[12px] border-2 border-border", categoryClasses(idea.category).fill, "text-on-accent")}
        >
          {Icon ? <Icon className="size-[18px]" strokeWidth={2.5} /> : <span className="size-2.5 rounded-full bg-current" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-foreground">{idea.title}</span>
          {nearLabel ? <span className="block truncate text-[13px] text-muted-foreground">{nearLabel}</span> : null}
        </span>
      </button>
      {currentUserId && <VoteControl tripId={tripId} itemId={idea.id} votes={votes} currentUserId={currentUserId} />}
    </div>
  );
}
