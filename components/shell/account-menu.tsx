"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { adminQueueLabel, adminQueueTotal } from "@/lib/admin-queue";
import {
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuLabel,
  ResponsiveMenuSeparator,
} from "@/components/ui/responsive-menu";
import { SignOutMenuItem } from "@/components/ui/sign-out-button";
import { openFeedback } from "@/components/feedback/feedback-events";
import { travellerName } from "@/lib/traveller";
import type { ShellUser } from "@/components/shell/shell-user";

export interface AccountMenuContentProps extends Pick<ShellUser, "user" | "isAdmin" | "adminQueue"> {
  /** An "Account" row — off where an Account link already sits beside the avatar (the sidebar footer). */
  showAccount?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
}

// The menu is a Radix menu on a desktop and a Radix dialog on a phone, and
// either way its trigger's aria-controls names the id of the surface it opened.
function openerOf(item: HTMLElement | null): HTMLElement | null {
  const surfaceId = item?.closest('[role="menu"], [role="dialog"]')?.id;
  if (!surfaceId) return null;
  return Array.from(document.querySelectorAll<HTMLElement>("[aria-controls]")).find((el) => el.getAttribute("aria-controls") === surfaceId) ?? null;
}

/**
 * The Traveller's avatar menu: one list for every place an avatar opens it
 * (the phone header, the Dock at 768–1279px, the sidebar footer at ≥1280px),
 * so Help, What's new, Admin (with its Admin queue badge — CONTEXT.md; with
 * the avatar dot, often the operator's only signal something is waiting) and
 * Sign out can never drift apart between them.
 */
export function AccountMenuContent({
  user,
  isAdmin,
  adminQueue,
  showAccount = true,
  align = "end",
  side,
}: AccountMenuContentProps) {
  const feedbackChosen = React.useRef(false);
  const feedbackItem = React.useRef<HTMLElement>(null);
  return (
    <ResponsiveMenuContent
      align={align}
      side={side}
      title="Account"
      className="min-w-0 sm:min-w-52"
      onCloseAutoFocus={(event) => {
        if (!feedbackChosen.current) return;
        feedbackChosen.current = false;
        event.preventDefault();
      }}
    >
      <ResponsiveMenuLabel className="flex flex-col gap-0.5">
        <span className="text-body font-semibold text-foreground">{travellerName(user)}</span>
        {user.email ? <span className="text-meta text-muted-foreground">{user.email}</span> : null}
      </ResponsiveMenuLabel>

      <ResponsiveMenuSeparator />

      <ResponsiveMenuItem asChild>
        <Link prefetch={false} href="/help">How to use Teepee</Link>
      </ResponsiveMenuItem>

      <ResponsiveMenuItem asChild>
        <Link prefetch={false} href="/whats-new">What’s new</Link>
      </ResponsiveMenuItem>

      <ResponsiveMenuItem
        ref={feedbackItem}
        onSelect={() => {
          feedbackChosen.current = true;
          openFeedback(openerOf(feedbackItem.current));
        }}
      >
        Feedback
      </ResponsiveMenuItem>

      {showAccount && (
        <ResponsiveMenuItem asChild>
          <Link prefetch={false} href="/account">Account</Link>
        </ResponsiveMenuItem>
      )}

      {isAdmin && (
        <ResponsiveMenuItem asChild>
          <Link prefetch={false} href="/admin" className="flex items-center justify-between gap-2">
            <span>Admin</span>
            {adminQueueTotal(adminQueue) > 0 && (
              <Badge variant="destructive" aria-label={adminQueueLabel(adminQueue)}>
                {adminQueueTotal(adminQueue) > 9 ? "9+" : adminQueueTotal(adminQueue)}
              </Badge>
            )}
          </Link>
        </ResponsiveMenuItem>
      )}

      <ResponsiveMenuSeparator />

      <SignOutMenuItem />
    </ResponsiveMenuContent>
  );
}
