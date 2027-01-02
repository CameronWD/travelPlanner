import { Paperclip } from "lucide-react";
import { AttachmentLink } from "@/components/trip/attachment-link";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { attachmentName } from "@/lib/attachment-name";
import { splitBookingFiles } from "@/lib/booking-files";

function FileList({ files }: { files: AttachmentView[] }) {
  return (
    <ul className="flex flex-col">
      {files.map((a) => (
        <li key={a.id}>
          <AttachmentLink href={a.url} mime={a.mime}
            className="inline-flex w-full flex-col justify-center pointer-coarse:min-h-8 text-meta text-muted-foreground hover:text-foreground underline">
            <span className="flex min-w-0 items-center gap-1">
              <Paperclip className="size-3 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{attachmentName(a)}</span>
            </span>
            {a.filedOn ? <>{" "}<span className="break-words pl-4 text-muted-foreground/80"><span className="sr-only">on </span>{a.filedOn}</span></> : null}
          </AttachmentLink>
        </li>
      ))}
    </ul>
  );
}

export function AttachmentLinks({ attachments }: { attachments: AttachmentView[] }) {
  if (!attachments.length) return null;
  const { own, partner } = splitBookingFiles(attachments);
  return (
    <div className="mt-1 flex flex-col">
      {own.length ? <FileList files={own} /> : null}
      {partner.length ? (
        <>
          <p className={own.length ? "mt-1.5 text-meta font-semibold text-muted-foreground" : "text-meta font-semibold text-muted-foreground"}>Rest of this booking</p>
          <FileList files={partner} />
        </>
      ) : null}
    </div>
  );
}
