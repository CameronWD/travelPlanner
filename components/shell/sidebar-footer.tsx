"use client";

import Link from "next/link";
import { MessageSquarePlus } from "lucide-react";
import { ResponsiveMenu, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { AdminQueueDot } from "@/components/shell/admin-queue-dot";
import { openFeedback } from "@/components/feedback/feedback-events";
import { AccountMenuContent } from "@/components/shell/account-menu";
import type { ShellUser } from "@/components/shell/shell-user";
import { hasAdminQueue, withAdminQueueName } from "@/lib/admin-queue";
import { travellerName } from "@/lib/traveller";

/**
 * The sidebar's foot (≥1280px): avatar (opens the account menu — Help,
 * What's new, Admin + badge, Sign out) and display name over an "Account"
 * link. Account has its own control here, so the menu leaves it out. The
 * theme toggle that used to end the row is parked with dark mode (spec
 * 2026-10-04 §F, docs/archive/open-follow-ups.md DM-01).
 */
export function SidebarFooter({
  user,
  isAdmin,
  adminQueue,
}: Pick<ShellUser, "user" | "isAdmin" | "adminQueue">) {
  return (
    <div className="mt-auto flex items-center gap-2 border-t-2 border-border px-1.5 pt-3.5">
      <ResponsiveMenu>
        <ResponsiveMenuTrigger
          className="relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label={withAdminQueueName("Open traveller menu", isAdmin, adminQueue)}
        >
          <TravellerAvatar traveller={user} size={36} />
          {hasAdminQueue(isAdmin, adminQueue) && <AdminQueueDot />}
        </ResponsiveMenuTrigger>
        <AccountMenuContent
          user={user}
          isAdmin={isAdmin}
          adminQueue={adminQueue}
          showAccount={false}
          side="top"
          align="start"
        />
      </ResponsiveMenu>
      {/* The whole name-over-"Account" block is the link, so it clears the 44px floor. */}
      <Link prefetch={false} href="/account" className="group flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md">
        <span className="truncate text-body font-bold text-foreground">{travellerName(user)}</span>
        <span className="text-meta text-muted-foreground underline-offset-2 group-hover:underline">Account</span>
      </Link>
      <button
        type="button"
        aria-label="Feedback"
        onClick={() => openFeedback()}
        className="grid size-11 shrink-0 place-items-center rounded-md border-2 border-border bg-card text-foreground hover:shadow-hard-1"
      >
        <MessageSquarePlus className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
