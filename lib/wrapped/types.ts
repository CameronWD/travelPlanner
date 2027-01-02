import type { LatLng } from "@/lib/geo";

export const STOP_TONES = ["sky", "sun", "leaf", "lilac", "pink", "teal"] as const;
export type StopTone = (typeof STOP_TONES)[number];
export type WrappedTone = "cream" | "coral" | "ink" | StopTone;

export interface WrappedPerson { id: string; name: string; initial: string }
export interface WrappedPhoto { url: string; smallUrl: string }
export interface WrappedStop { id: string; name: string; arriveDate: string; departDate: string; tone: StopTone }
export interface WrappedLeg {
  mode: string;
  fromStopId: string | null;
  toStopId: string | null;
  from: LatLng | null;
  to: LatLng | null;
  depAt: Date | null;
  arrAt: Date | null;
}
export interface WrappedEntry { date: string; authorId: string; caption: string; photo: WrappedPhoto }
export interface WrappedVerdict { authorId: string; score: number | null; comment: string }
export interface WrappedSnack {
  id: string; date: string; name: string; stopId: string | null; createdAt: string;
  photo: WrappedPhoto | null; verdicts: WrappedVerdict[];
}
export interface WrappedItem { date: string; title: string; startTime: string | null; category: string }

export interface WrappedInput {
  audience: "traveller" | "share";
  trip: { name: string; startDate: string; endDate: string; homeName: string | null };
  people: WrappedPerson[];
  stops: WrappedStop[];
  legs: WrappedLeg[] | null;
  journal: WrappedEntry[];
  snacks: WrappedSnack[];
  items: WrappedItem[] | null;
}

export interface PersonScore { person: WrappedPerson; score: number | null }
export interface CountedSnack extends WrappedSnack { scores: PersonScore[]; combined: number | null; spread: number | null }
export interface Polaroid { photo: WrappedPhoto | null; tone: StopTone | null; caption: string | null; alt: string }
export type RouteRow =
  | { kind: "stop"; name: string; nights: number; tone: StopTone; photo: WrappedPhoto | null }
  | { kind: "leg"; label: string };
export interface NumberTile { big: string; label: string; small: string; tone: StopTone | "white" }
export interface TopRow { name: string; stopName: string | null; thumb: Polaroid; score: number; otherLine: string | null }
export interface BottomRow { name: string; sub: string; thumb: Polaroid; scores: PersonScore[] }

export type WrappedCard =
  | { key: "opening"; tone: "coral"; title: string; byline: string; line: string; photos: Polaroid[]; fallbackTones: StopTone[] }
  | { key: "route"; tone: "cream"; rows: RouteRow[]; modeLine: string | null }
  | { key: "numbers"; tone: "cream"; total: string; earthLine: string; earthPct: number; homeName: string | null; tiles: NumberTile[]; footnote: string | null }
  | { key: "journal"; tone: "ink"; photos: Polaroid[]; legend: { name: string; tone: StopTone }[]; foot: string }
  | { key: "same-day"; tone: StopTone | "coral"; heading: string; views: { person: WrappedPerson; photo: WrappedPhoto; caption: string }[]; foot: string }
  | { key: "snack-joint"; tone: StopTone | "coral"; name: string; polaroid: Polaroid; scores: PersonScore[]; foot: string }
  | { key: "snack-top"; tone: "coral" | "ink"; person: WrappedPerson; personIndex: number; kicker: string; headline: string; rows: TopRow[]; foot: string }
  | { key: "snack-bottom"; tone: "cream"; rows: BottomRow[]; foot: string | null }
  | { key: "split"; tone: StopTone | "coral"; name: string; polaroid: Polaroid; sides: { person: WrappedPerson; score: number; comment: string }[]; foot: string }
  | { key: "ate-best"; tone: StopTone; stopName: string; line: string; polaroids: Polaroid[]; tags: string[] }
  | { key: "busiest"; tone: StopTone | "coral"; heading: string; polaroids: Polaroid[]; rows: { time: string | null; title: string; category: string }[]; more: string | null }
  | { key: "closing"; tone: "ink"; line: string | null; polaroids: Polaroid[]; photoCount: number };
export type WrappedCardKey = WrappedCard["key"];
