"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRef } from "react";
import { Link as LinkIcon, Plus } from "lucide-react";
import { toastRejected } from "@/components/ui/action-failure";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/use-toast";
import { COPY } from "@/lib/wrapped/copy";

export async function shareLink(url: string, title?: string): Promise<boolean> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(title ? { url, title } : { url });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return false;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast({ title: COPY.sheet.copied });
  } catch {
    toastRejected(COPY.sheet.copyFailed);
    return false;
  }
  return true;
}

const ROW =
  "pressable flex min-h-11 w-full shrink-0 items-center gap-2.5 rounded-md border-2 border-border bg-card px-3 text-left text-body font-bold";

export function SendSheet({
  open,
  onClose,
  links,
  settingsHref,
}: {
  open: boolean;
  onClose(): void;
  links: { label: string; url: string }[];
  settingsHref: string;
}) {
  const opener = useRef<Element | null>(null);
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current instanceof HTMLElement) opener.current.focus();
        }}
      >
        <SheetTitle className="pr-14">{COPY.sheet.title}</SheetTitle>
        {links.length === 0 ? (
          <>
            <p className="text-body text-muted-foreground">{COPY.sheet.none}</p>
            <Link prefetch={false} href={settingsHref as Route} className={ROW}>
              <Plus className="size-4 shrink-0" aria-hidden="true" />
              {COPY.sheet.setUp}
            </Link>
          </>
        ) : (
          <ul className="flex flex-col gap-2">
            {links.map((link) => (
              <li key={link.url}>
                <button
                  type="button"
                  className={ROW}
                  onClick={() => void shareLink(link.url).then((sent) => sent && onClose())}
                >
                  <LinkIcon className="size-4 shrink-0" aria-hidden="true" />
                  {link.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
