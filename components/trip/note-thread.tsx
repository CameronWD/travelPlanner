"use client";

import * as React from "react";
import { failureMessage } from "@/components/ui/failure-message";
import { MessageCircle, Trash2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { relativeTime } from "@/lib/relative-time";
import { addNote, deleteNote } from "@/server/actions/notes";
import type { TargetType } from "@/lib/enum-values";
import { travellerName, type TravellerLike } from "@/lib/traveller";
import { AnimatedList, AnimatedItem } from "@/components/ui/animated-list";
import { useDeleteWithConfirm } from "@/components/ui/use-delete-with-confirm";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface NoteView {
  id: string;
  body: string;
  createdAt: Date;
  author: TravellerLike;
}

export interface NoteThreadProps {
  tripId: string;
  targetType: TargetType;
  targetId: string;
  notes: NoteView[];
  currentUserId: string;
  /** If true, renders inline (expanded) rather than in a popover trigger. */
  inline?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Inner thread (used both inline and inside popover)
// ---------------------------------------------------------------------------

interface ThreadBodyProps {
  tripId: string;
  targetType: TargetType;
  targetId: string;
  notes: NoteView[];
  currentUserId: string;
}

function ThreadBody({
  tripId,
  targetType,
  targetId,
  notes,
  currentUserId,
}: ThreadBodyProps) {
  const [body, setBody] = React.useState("");
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const now = new Date();

  const { requestDelete, isPending: deleteIsPending, dialog } = useDeleteWithConfirm({
    action: async (noteId: string) => deleteNote(noteId),
    buildConfirm: (noteId: string) => {
      const excerpt = notes.find((n) => n.id === noteId)?.body ?? "";
      const title = excerpt
        ? `Delete “${excerpt.length > 60 ? excerpt.slice(0, 60) + "…" : excerpt}”?`
        : "Delete this note?";
      return {
        title,
        description: "This note will be permanently removed.",
        confirmLabel: "Delete",
        destructive: true,
      };
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setError(null);

    startTransition(async () => {
      try {
        const result = await addNote(tripId, { targetType, targetId, body: trimmed });
        if (result.success) {
          setBody("");
        } else {
          setError(result.errors.body?.[0] ?? "Couldn’t add that note. Try again.");
        }
      } catch {
        setError(failureMessage("Couldn’t add that note. Try again."));
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {dialog}
      {/* Notes list */}
      {notes.length > 0 ? (
        <AnimatedList as="ul" role="list" className="flex flex-col gap-2.5">
          {notes.map((note) => (
            <AnimatedItem key={note.id} as="li" className="flex gap-2">
              <TravellerAvatar traveller={note.author} size={24} className="mt-0.5 shrink-0" />

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-meta font-semibold text-foreground">
                    {note.author.id === currentUserId
                      ? "You"
                      : travellerName(note.author)}
                  </span>
                  <span className="shrink-0 text-caption text-muted-foreground">
                    {relativeTime(new Date(note.createdAt), now)}
                  </span>
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-meta text-muted-foreground">
                  {note.body}
                </p>
              </div>

              {/* Delete — any trip member can tidy up */}
              <Button
                variant="ghost"
                size="icon"
                disabled={isPending || (deleteIsPending && deletingId !== note.id) || undefined}
                loading={deleteIsPending && deletingId === note.id}
                onClick={() => {
                  setDeletingId(note.id);
                  requestDelete(note.id);
                }}
                aria-label="Delete note"
                className="size-8 shrink-0 self-start text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </AnimatedItem>
          ))}
        </AnimatedList>
      ) : (
        <p className="text-meta text-muted-foreground/60 italic">No notes yet.</p>
      )}

      {/* Add note form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
        <Textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Add a note…"
          disabled={isPending}
          className="min-h-16 resize-none text-meta"
          aria-label="Note body"
          maxLength={2000}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              handleSubmit(e as unknown as React.FormEvent);
            }
          }}
        />
        {error && <p className="text-meta text-destructive">{error}</p>}
        <Button
          type="submit"
          size="sm"
          variant="primary"
          loading={isPending}
          disabled={!body.trim() || undefined}
          className="self-end h-7 gap-1.5 px-3 text-meta"
        >
          <Send className="size-3" aria-hidden="true" />
          Add note
        </Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// NoteThread (public component)
// ---------------------------------------------------------------------------

/**
 * A collapsible note thread attached to any trip entity.
 *
 * By default renders as a "💬 N" trigger button that opens a Popover.
 * Pass `inline` to render expanded inline (e.g. in a full-page context).
 */
export function NoteThread({
  tripId,
  targetType,
  targetId,
  notes,
  currentUserId,
  inline = false,
}: NoteThreadProps) {
  if (inline) {
    return (
      <div className="flex flex-col gap-2">
        <h4 className="text-meta font-semibold uppercase tracking-wide text-muted-foreground">
          Notes
        </h4>
        <ThreadBody
          tripId={tripId}
          targetType={targetType}
          targetId={targetId}
          notes={notes}
          currentUserId={currentUserId}
        />
      </div>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 px-2 text-meta text-muted-foreground hover:text-foreground"
          title={notes.length === 0 ? "Notes" : `Notes (${notes.length})`}
          aria-label={notes.length === 0 ? "Notes" : `Notes (${notes.length})`}
        >
          <MessageCircle className="size-3.5" aria-hidden="true" />
          {notes.length > 0 && (
            <span className="font-semibold">{notes.length}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-1rem)] sm:w-80"
        align="end"
        side="bottom"
        sideOffset={6}
      >
        <div className="flex flex-col gap-3">
          <h4 className="text-body font-semibold text-foreground">Notes</h4>
          <ThreadBody
            tripId={tripId}
            targetType={targetType}
            targetId={targetId}
            notes={notes}
            currentUserId={currentUserId}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
