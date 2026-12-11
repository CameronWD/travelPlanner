"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TAB_BAR_MENU_COLLISION_PADDING } from "@/components/ui/tab-bar";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { markAllRead } from "@/server/actions/activity";
import { activityLine, viaLabel } from "@/lib/activity";
import { relativeTime } from "@/lib/relative-time";
import { travellerName, type TravellerLike } from "@/lib/traveller";
import { useTripHref } from "@/components/trip/use-trip-href";
import { markTripRead, useShownUnread } from "@/components/trip/unread-store";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// Local shape — mirrors what getRecentActivity returns without importing Prisma
// ---------------------------------------------------------------------------

export interface RecentActivity {
  id: string;
  verb: string;
  entityType: string;
  entityLabel: string;
  changes: unknown;
  createdAt: Date;
  actor: TravellerLike;
  /** null = written by the app; "CLAUDE" = written through a Claude connection. */
  source?: string | null;
}

interface Props {
  tripId: string;
  unreadCount: number;
  recent: RecentActivity[];
  className?: string;
  placement?: "top-bar";
}

/** True while a scroll box has content below its visible window. */
function hasMoreBelow(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight > 1;
}

export function NotificationBell({ tripId, unreadCount, recent, className, placement }: Props) {
  const inTopBar = placement === "top-bar";
  const tripHref = useTripHref(tripId);
  const [isPending, setPending] = useState(false);
  const [moreBelow, setMoreBelow] = useState(false);
  // Measured when the list mounts (the menu opening) and on every scroll.
  const measureList = useCallback((el: HTMLUListElement | null) => {
    if (el) setMoreBelow(hasMoreBelow(el));
  }, []);

  const [failed, setFailed] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [seenCount, setSeenCount] = useState(unreadCount);
  if (seenCount !== unreadCount) {
    setSeenCount(unreadCount);
    setCleared(false);
    setFailed(false);
  }
  const storeUnread = useShownUnread(tripId, unreadCount, recent[0]?.createdAt ?? null);
  const shownUnread = cleared ? 0 : storeUnread;

  const displayCount = shownUnread > 9 ? "9+" : shownUnread > 0 ? String(shownUnread) : null;

  async function handleMarkAllRead() {
    setFailed(false);
    setCleared(true);
    setPending(true);
    let readAt: string | null = null;
    try {
      const result = await markAllRead(tripId);
      if (result.success) readAt = result.readAt;
    } catch {
      readAt = null;
    }
    setPending(false);
    if (readAt !== null) {
      markTripRead(tripId, readAt);
      setCleared(false);
    } else {
      setCleared(false);
      setFailed(true);
    }
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && setFailed(false)}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={
            shownUnread > 0
              ? `Notifications, ${shownUnread} unread`
              : "Notifications"
          }
          className={cn(
            "relative grid place-items-center border-2 border-border bg-card text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
            inTopBar
              ? "size-9 rounded-full after:absolute after:-inset-1 after:content-['']"
              : "pressable size-11 rounded-md shadow-hard-1 data-[state=open]:translate-x-0.5 data-[state=open]:translate-y-0.5 data-[state=open]:shadow-pressed",
            className,
          )}
        >
          <Bell className={inTopBar ? "size-[18px]" : "size-5"} strokeWidth={2.25} aria-hidden="true" />
          {displayCount !== null && (
            <span
              aria-hidden="true"
              className={cn("absolute grid h-5 min-w-5 place-items-center rounded-full border-2 border-border bg-coral px-1 text-caption font-extrabold leading-none text-on-accent motion-safe:tp-pop", inTopBar ? "-right-1.5 -top-1.5" : "-right-2 -top-2")}
            >
              {displayCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        collisionPadding={TAB_BAR_MENU_COLLISION_PADDING}
        className="w-[calc(100vw-2rem)] overflow-hidden rounded-xl border-2 border-border bg-background p-0 shadow-hard-4 sm:w-[22rem]"
      >
        <div className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-4">
          <p className="font-display text-section font-extrabold tracking-[-0.03em]">Notifications</p>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={isPending || shownUnread === 0}
            aria-busy={isPending || undefined}
            className="grid h-11 place-items-center rounded-full px-3 text-meta font-bold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:bg-transparent"
          >
            {shownUnread === 0 ? "All caught up ✓" : "Mark all read"}
          </button>
        </div>
        {failed && (
          <p role="alert" className="px-4 pb-2 text-meta font-semibold text-destructive">
            Couldn&apos;t mark as read. Try again.
          </p>
        )}

        {recent.length === 0 ? (
          <div className="flex flex-col items-center gap-1 border-t border-border-soft px-4 py-8 text-center">
            <p className="font-display text-body font-extrabold">All quiet</p>
            <p className="text-meta font-semibold text-muted-foreground">
              Changes your people make show up here.
            </p>
          </div>
        ) : (
          // LA-010: the list is its own scroll box, at most 320px and never
          // taller than the room above the tab bar ("See all activity"
          // sits below it, never over it); the fold lands mid-row, so fade the
          // bottom 1.5rem of the window to read as "more below" rather than a
          // date sliced in half. M-3: only while there is more below — a list
          // that fits, or one scrolled to its end, isn't faded at all.
          <ul
            ref={measureList}
            onScroll={(e) => setMoreBelow(hasMoreBelow(e.currentTarget))}
            data-more-below={moreBelow}
            className="max-h-[min(20rem,calc(var(--radix-dropdown-menu-content-available-height)-4.5rem))] overflow-y-auto pb-3 scroll-pb-3 data-[more-below=true]:[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]"
          >
            {recent.map((item, i) => {
              // The repo passes only unreadCount, not per-item read state, so the
              // first `unreadCount` rows (most recent first) get the unread treatment.
              const unread = i < shownUnread;
              const via = viaLabel(item.source);
              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex gap-3 border-t border-border-soft px-4 py-3",
                    unread && "bg-card",
                  )}
                >
                  <TravellerAvatar traveller={item.actor} size={32} className="shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-meta">
                    <span className={cn("text-foreground", unread ? "font-extrabold" : "font-semibold")}>
                      {travellerName(item.actor)}{" "}
                      <span className="font-semibold">
                        {activityLine({
                          verb: item.verb as Parameters<typeof activityLine>[0]["verb"],
                          entityType: item.entityType as Parameters<typeof activityLine>[0]["entityType"],
                          entityLabel: item.entityLabel,
                          changes: item.changes,
                        })}
                      </span>
                      {via && (
                        <>
                          <span className="text-muted-foreground" aria-hidden="true"> · </span>
                          <span className="text-muted-foreground">{via}</span>
                        </>
                      )}
                    </span>
                    <span className="text-meta font-semibold text-muted-foreground">
                      {relativeTime(new Date(item.createdAt))}
                    </span>
                  </div>
                  {unread ? (
                    <span
                      aria-label="Unread"
                      className="mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-border bg-coral"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        <Link
          prefetch={false}
          href={tripHref("/activity")}
          className="flex h-12 items-center justify-center border-t-2 border-border text-meta font-extrabold text-foreground hover:bg-muted"
        >
          See all activity
        </Link>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
