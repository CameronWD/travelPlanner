"use client";

import { useState, useTransition } from "react";
import { inviteToGlobe } from "@/server/actions/globe";
import type { GlobeMemberView } from "./types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  useDialogDirty,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export interface GlobeInviteButtonProps {
  members: GlobeMemberView[];
}

export function GlobeInviteButton({ members }: GlobeInviteButtonProps) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = useDialogDirty(email);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await inviteToGlobe(email);
      if (res.success) {
        setDone(true);
        setEmail("");
      } else {
        setError(res.errors["_"]?.join(", ") ?? "Couldn’t send invite. Try again.");
      }
    });
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setEmail("");
      setError(null);
      setDone(false);
    }
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Share
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent isDirty={dirty}>
          <DialogHeader>
            <DialogTitle>Share your Globe</DialogTitle>
            <DialogDescription>
              {members.length < 2
                ? "Invite someone to view and add markers to your Globe."
                : "Your Globe is shared with the people below."}
            </DialogDescription>
          </DialogHeader>

          {members.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-caption font-extrabold uppercase tracking-[0.08em]">Current members</p>
              <ul className="flex flex-col gap-1">
                {members.map((m) => (
                  <li
                    key={m.userId}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-md border-2 border-border bg-card px-3 py-2 text-body"
                  >
                    <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                      {m.name && (
                        <span className="font-extrabold">{m.name}</span>
                      )}
                      {m.email && (
                        <span className="text-meta font-semibold text-muted-foreground">{m.email}</span>
                      )}
                    </span>
                    <Badge className="shrink-0 capitalize">{m.role.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {members.length < 2 && (
            <div className="flex flex-col gap-3">
              <p className="text-caption font-extrabold uppercase tracking-[0.08em]">Invite someone</p>
              {done ? (
                <p className="text-body text-muted-foreground">
                  Invited. They’ll join when they next sign in.
                </p>
              ) : (
                <>
                  <Input
                    type="email"
                    placeholder="their@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    invalid={!!error}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submit();
                    }}
                  />
                  {error && (
                    <p className="text-body text-destructive">{error}</p>
                  )}
                  <Button onClick={submit} loading={pending}>
                    Invite
                  </Button>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
