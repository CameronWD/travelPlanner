"use client";

import * as React from "react";
import type { TargetType } from "@/lib/enum-values";
import { AttachmentList, type AttachmentView } from "@/components/trip/attachment-list";
import { FileTitleDialog } from "@/components/trip/file-title-dialog";
import { FileMoveDialog } from "@/components/trip/file-move-dialog";
import type { MoveTargetGroup } from "@/lib/attachment-move";
import type { ConfirmationKind } from "@/lib/booking-confirmation";
import { AppLink } from "@/components/navigation/app-link";
import { Paperclip, Search } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { groupFilesByTrip, WHOLE_TRIP_KEY } from "@/lib/files-groups";
import { ListRow } from "@/components/ui/list-row";
import type { FileOwner } from "@/lib/attachment-view";
import { FILES_SECTION_HEADER_CLASS } from "@/components/trip/files-section-class";

const CONFIRMATION_KIND_LABEL: Record<ConfirmationKind, string> = { TRANSPORT: "Transport", ACCOMMODATION: "Stay", ITEM: "Thing to do" };

export interface ConfirmationToAddRow {
  kind: ConfirmationKind;
  id: string;
  label: string;
  href: NonNullable<FileOwner["href"]>;
}

export interface FilesSection {
  type: TargetType;
  label: string;
  attachments: AttachmentView[];
}

const KIND_ORDER = ["Transport", "Accommodation", "Things to do", "Stops", "Trip"] as const;
type Kind = (typeof KIND_ORDER)[number];

const KIND_OF: Partial<Record<TargetType, Kind>> = {
  TRANSPORT: "Transport",
  ACCOMMODATION: "Accommodation",
  ITEM: "Things to do",
  STOP: "Stops",
};

function kindOf(file: AttachmentView): Kind {
  return (file.place && KIND_OF[file.place.targetType]) || "Trip";
}

function matches(file: AttachmentView, q: string): boolean {
  return [file.owner?.label, file.title, file.filename].some((v) => v?.toLowerCase().includes(q));
}

export function FilesIndex({
  tripId,
  tripAttachments,
  sections,
  moveTargets,
  toAdd,
  stops,
  today,
}: {
  tripId: string;
  tripAttachments: AttachmentView[];
  sections: FilesSection[];
  moveTargets: MoveTargetGroup[];
  toAdd: ConfirmationToAddRow[];
  stops: { id: string; name: string; arriveDate: string | null; sortOrder: number }[];
  today: string | null;
}) {
  const [renaming, setRenaming] = React.useState<AttachmentView | null>(null);
  const [moving, setMoving] = React.useState<AttachmentView | null>(null);
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<Kind | null>(null);

  const all = React.useMemo(() => [...tripAttachments, ...sections.flatMap((s) => s.attachments)], [tripAttachments, sections]);
  const kinds = KIND_ORDER.filter((k) => all.some((f) => kindOf(f) === k));
  const q = query.trim().toLowerCase();
  const filtering = kind !== null || q !== "";
  const shown = all.filter((f) => (!kind || kindOf(f) === kind) && (!q || matches(f, q)));
  const groups = groupFilesByTrip(shown, stops, today);
  const wholeTrip = groups.find((g) => g.key === WHOLE_TRIP_KEY);
  const others = groups.filter((g) => g.key !== WHOLE_TRIP_KEY);
  const soon = others.filter((g) => g.key === "soon");
  const byStop = others.filter((g) => g.key !== "soon");

  const confirmations =
    toAdd.length > 0 ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 pt-2">
            <h3 className={FILES_SECTION_HEADER_CLASS}>Booking confirmations to add</h3>
            <span className="text-meta font-semibold tabular-nums text-muted-foreground">{toAdd.length}</span>
            <span aria-hidden="true" className="h-px flex-1 bg-border-soft" />
          </div>
          <ul className="flex flex-col divide-y-2 divide-border-soft rounded-xl border-2 border-border bg-card px-3">
            {toAdd.map((row) => (
              <li key={`${row.kind}:${row.id}`}>
                <ListRow
                  as={AppLink}
                  href={row.href}
                  tile={<Paperclip className="size-4" strokeWidth={2.5} />}
                  tileTone="sun"
                  title={<span className="line-clamp-2 break-words text-body font-bold">{row.label}</span>}
                  sub={CONFIRMATION_KIND_LABEL[row.kind]}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null;

  const groupBlock = (g: { key: string; heading: string; files: AttachmentView[] }) => (
    <div key={g.key} className="flex flex-col gap-3">
      <div className="flex items-center gap-2 pt-2">
        <h3 className={FILES_SECTION_HEADER_CLASS}>{g.heading}</h3>
        <span className="text-meta font-semibold tabular-nums text-muted-foreground">{g.files.length}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-border-soft" />
      </div>
      <AttachmentList tripId={tripId} targetType="TRIP" attachments={g.files} showUpload={false} cardLink onRename={setRenaming} onMove={setMoving} />
    </div>
  );

  return (
    <>
      {today === null ? confirmations : null}

      {all.length > 0 ? (
        <div className="flex flex-col gap-2">
          <label className="flex h-11 items-center gap-2 rounded-sm border-2 border-border bg-card px-3">
            <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <input
              aria-label="Search files"
              placeholder="Search files"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-body font-semibold outline-none"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Chip touch selected={kind === null} onClick={() => setKind(null)}>All</Chip>
            {kinds.map((k) => (
              <Chip key={k} touch selected={kind === k} onClick={() => setKind(kind === k ? null : k)}>{k}</Chip>
            ))}
          </div>
        </div>
      ) : null}

      {soon.map(groupBlock)}

      {filtering && shown.length === 0 ? <p className="text-body text-muted-foreground">No files match.</p> : null}

      {filtering && !wholeTrip ? null : (
        <div className="flex flex-col gap-3">
          {all.length > 0 ? (
            <div className="flex items-center gap-2 pt-2">
              <h3 className={FILES_SECTION_HEADER_CLASS}>Whole trip</h3>
              <span className="text-meta font-semibold tabular-nums text-muted-foreground">{wholeTrip?.files.length ?? 0}</span>
              <span aria-hidden="true" className="h-px flex-1 bg-border-soft" />
            </div>
          ) : null}
          <AttachmentList tripId={tripId} targetType="TRIP" attachments={wholeTrip?.files ?? []} cardLink onRename={setRenaming} onMove={setMoving} />
        </div>
      )}

      {byStop.map(groupBlock)}

      {today !== null ? confirmations : null}

      <FileTitleDialog file={renaming ? { id: renaming.id, title: renaming.title } : null} onOpenChange={(o) => !o && setRenaming(null)} />
      {moving ? <FileMoveDialog attachmentId={moving.id} targets={moveTargets} onDone={() => setMoving(null)} /> : null}
    </>
  );
}
