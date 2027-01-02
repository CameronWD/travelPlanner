"use client";

import { COPY } from "@/lib/wrapped/copy";
import type { WrappedPerson, WrappedTone } from "@/lib/wrapped/types";
import { Avatar } from "./parts";
import { useWrappedPlayer } from "./player-context";

export function CardShell({
  tone,
  label,
  tripName,
  people,
  children,
}: {
  tone: WrappedTone;
  label: string;
  tripName: string;
  people: WrappedPerson[];
  children: React.ReactNode;
}) {
  const { index, total, readOnly, close } = useWrappedPlayer();
  return (
    <article className={`tw tw--${tone === "ink" ? "dark" : tone}`} aria-label={`${label}, card ${index + 1} of ${total}`}>
      <div className="tw-progress" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i <= index ? "is-done" : undefined} />
        ))}
      </div>
      <div className="tw-meta">
        <div className="tw-who">
          <span className="tw-avs" aria-hidden="true">
            {people.map((person, i) => (
              <Avatar key={person.id} person={person} index={i} />
            ))}
          </span>
          <span className="tw-name">{tripName}</span>
        </div>
        {readOnly ? (
          <span className="tw-tag">{COPY.readOnly}</span>
        ) : (
          <button className="tw-close" type="button" aria-label={COPY.closeLabel} onClick={() => close()}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </div>
      <div className="tw-body">{children}</div>
    </article>
  );
}
