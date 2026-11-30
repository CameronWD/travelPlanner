import type { Route } from "next";
import type { TargetType } from "@/lib/enum-values";

export interface AttachmentView {
  id: string;
  filename: string;
  /** A Traveller-given name (CONTEXT.md "Attachment"); shown in place of the filename when set. */
  title?: string | null;
  mime: string;
  size: number;
  url: string;
  uploadedById: string;
  createdAt: Date;
  owner?: FileOwner | null;
  targetId?: string | null;
  /** False on files Move would refuse (an Item's photo, a Journal photo); the Files page hides Move for them. */
  movable?: boolean;
  filedOn?: string | null;
  place?: FilePlace | null;
}

export interface FilePlace {
  targetType: TargetType;
  stopId: string | null;
  date: string | null;
  // A stay's last night: Files counts its file as today's from `date` through this.
  until?: string | null;
}

/** What a file is attached to, as Files shows it: a name, and a link to where it lives (null when the owner is gone). */
export interface FileOwner {
  label: string;
  href: Route | null;
  place?: FilePlace;
}
