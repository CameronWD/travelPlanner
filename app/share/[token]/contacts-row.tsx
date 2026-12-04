import { ChevronDown } from "lucide-react";
import type { ShareTraveller } from "@/lib/share/share-traveller";
import { travellersLabel } from "@/lib/share/view";
import { cn } from "@/lib/cn";
import styles from "./trip-card.module.css";

export function ContactsRow({ travellers, className }: { travellers: ShareTraveller[]; className?: string }) {
  const contacts = travellers.filter((t) => t.mobile || t.travelNumber);
  if (contacts.length === 0) return null;
  return (
    <details data-slot="share-contacts-row" className={cn("group rounded-[14px] border-2 border-border bg-card", className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-[12px] px-3.5 py-2 text-sm font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-coral [&::-webkit-details-marker]:hidden">
        <span>{`Contact ${travellersLabel(contacts.map((t) => t.firstName))}`}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ul aria-label="Contact details" data-slot="share-contacts" className={cn(styles.contacts, "px-3.5 pb-2.5")}>
        {contacts.map((t) => (
          <li key={t.id} className={styles.contact}>
            <span className={styles.contactName}>{t.firstName}</span>
            {t.mobile ? <span>Mobile {t.mobile}</span> : null}
            {t.travelNumber ? <span>Travel number {t.travelNumber}</span> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
