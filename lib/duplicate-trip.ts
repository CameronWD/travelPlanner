/**
 * Pure builder for the Duplicate-trip feature. Transforms a source Trip
 * snapshot into create-data keyed by SOURCE ids, applying the copy/reset/drop
 * rules from ADR-0018. No db, no id minting, no network — the server action
 * mints ids and remaps relationships from the `sourceId` keys.
 *
 * Rules: keep the skeleton (stops as rough, chapters as rough, items as
 * unscheduled wishlist, transport connections stripped, checklist text);
 * Opening hours kept; the Try list kept with every tick reset; reset every date (Booking state, book-by and Slot time
 * fall to the column defaults with the references and dates); drop accommodations, costs, FX rates, and all history
 * (handled by simply not reading them into the source snapshot).
 */

import { creationAnchor } from "@/lib/transport-anchor";
import type { TransportDetails } from "@/lib/transport-details";
import { untickAll } from "@/lib/try-list";
import { parseTryList, serializeTryList } from "@/lib/validations/try-list";
import { defaultBookingState, transportBookingSubject } from "@/lib/booking-state";
import type { BookingState } from "@/lib/enum-values";

interface DuplicateSourceChapter {
  id: string;
  name: string;
  colour: string;
  startDate: string | null;
  endDate: string | null;
  sortOrder: number;
}

interface DuplicateSourceStop {
  id: string;
  name: string;
  country: string | null;
  countryCode?: string | null;
  region?: string | null;
  lat: number | null;
  lng: number | null;
  placeId?: string | null;
  timezone: string | null;
  arriveDate: string | null;
  departDate: string | null;
  nights: number | null;
  pinned: boolean;
  sortOrder: number;
  chapterId: string | null;
  chapterSortOrder: number;
  notes: string | null;
  localTravelMode?: string | null;
  surprisePlannerId?: string | null;
  surpriseForIds?: string | null;
  surpriseRevealedAt?: Date | null;
}

interface DuplicateSourceItem {
  stopId: string | null;
  title: string;
  category: string;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  lat: number | null;
  lng: number | null;
  countryCode: string | null;
  placeId?: string | null;
  businessStatus?: string | null;
  statusCheckedAt?: Date | null;
  endAddress?: string | null;
  endLat?: number | null;
  endLng?: number | null;
  endPlaceId?: string | null;
  address: string | null;
  link: string | null;
  booking: string | null;
  notes: string | null;
  /** CONTEXT.md "Opening hours" — the place's, so kept like the address (spec 2026-10-17 R4). */
  openingHours?: string | null;
  /** CONTEXT.md "Try list" (R6) — kept with the thing to do, every tick reset (a fresh Trip has tried nothing). */
  tryList?: string | null;
  /** CONTEXT.md "Share link" — carried into the copy so a hidden Item stays hidden. */
  hiddenFromShares?: boolean;
  surprisePlannerId?: string | null;
  surpriseForIds?: string | null;
  surpriseRevealedAt?: Date | null;
  skipped?: boolean;
}

interface DuplicateSourceTransport extends TransportDetails {
  fromStopId: string | null;
  toStopId: string | null;
  /** The leg's explicit slot, when it has one (lib/transport-anchor). */
  anchorStopId?: string | null;
  mode: string;
  depPlace: string | null;
  arrPlace: string | null;
  depAt: Date | null;
  arrAt: Date | null;
  reference: string | null;
  notes: string | null;
  depLat: number | null;
  depLng: number | null;
  arrLat: number | null;
  arrLng: number | null;
  depPlaceId?: string | null;
  arrPlaceId?: string | null;
  depCountryCode?: string | null;
  depRegion?: string | null;
  arrCountryCode?: string | null;
  arrRegion?: string | null;
  depTimezone?: string | null;
  arrTimezone?: string | null;
}

interface DuplicateSourceChecklistItem {
  kind: string;
  text: string;
  dueDate: string | null;
  ownerId: string | null;
}

export interface DuplicateSource {
  name: string;
  homeCurrency: string;
  drivingWindingFactor: number;
  drivingAvgSpeedKph: number;
  chapters: DuplicateSourceChapter[];
  stops: DuplicateSourceStop[];
  items: DuplicateSourceItem[];
  transports: DuplicateSourceTransport[];
  checklistItems: DuplicateSourceChecklistItem[];
}

export interface DuplicatePlan {
  trip: { name: string; homeCurrency: string; drivingWindingFactor: number; drivingAvgSpeedKph: number };
  chapters: Array<{ sourceId: string; data: { name: string; colour: string; startDate: null; endDate: null; sortOrder: number } }>;
  stops: Array<{
    sourceId: string;
    sourceChapterId: string | null;
    data: {
      name: string; country: string | null; countryCode: string | null; region: string | null; lat: number | null; lng: number | null; placeId: string | null; timezone: string | null;
      arriveDate: null; departDate: null; nights: number; pinned: false; sortOrder: number; chapterSortOrder: number; notes: string | null; localTravelMode: string | null;
      surprisePlannerId: string | null; surpriseForIds: string | null; surpriseRevealedAt: Date | null;
    };
  }>;
  items: Array<{
    sourceStopId: string | null;
    data: {
      title: string; category: string; date: null; startTime: null; endTime: null; booking: null;
      lat: number | null; lng: number | null; countryCode: string | null; placeId: string | null; businessStatus: string | null;
      statusCheckedAt: Date | null;
      endAddress: string | null; endLat: number | null; endLng: number | null; endPlaceId: string | null;
      address: string | null; link: string | null; notes: string | null; sortOrder: number;
      openingHours: string | null;
      tryList: string | null;
      skipped: boolean;
      hiddenFromShares: boolean;
      surprisePlannerId: string | null; surpriseForIds: string | null; surpriseRevealedAt: Date | null;
    };
  }>;
  transports: Array<{
    sourceFromStopId: string | null;
    sourceToStopId: string | null;
    /** The slot the leg renders in on the copy, as a SOURCE stop id; null = head. */
    sourceAnchorStopId: string | null;
    data: {
      mode: string; depPlace: string | null; arrPlace: string | null; depAt: null; arrAt: null; reference: null; notes: null;
      // Travel details are per-booking, like the reference.
      carrier: null; serviceNumber: null; seat: null; terminal: null; gate: null; coach: null; platform: null;
      depLat: number | null; depLng: number | null; arrLat: number | null; arrLng: number | null;
      depPlaceId: string | null; arrPlaceId: string | null;
      depCountryCode: string | null; depRegion: string | null; arrCountryCode: string | null; arrRegion: string | null; sortOrder: number;
      depTimezone: string | null; arrTimezone: string | null;
      bookingState: BookingState; bookingStateSet: false;
    };
  }>;
  checklistItems: Array<{ data: { kind: string; text: string; done: false; dueDate: null; assignedToId: null; ownerId: string | null; sortOrder: number } }>;
}

/** Whole nights between two YYYY-MM-DD dates (UTC midnight diff). */
function nightsBetween(arrive: string, depart: string): number {
  const a = Date.parse(`${arrive}T00:00:00Z`);
  const d = Date.parse(`${depart}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(d)) return 1;
  return Math.max(1, Math.round((d - a) / 86_400_000));
}

export function buildDuplicatePlan(source: DuplicateSource, newName: string, duplicatorId: string): DuplicatePlan {
  // Every copied Stop is rough, so the copy's plan order (ADR 0038) is plain
  // sortOrder — each leg's slot is resolved against that, not the source's dates.
  const copyOrder = [...source.stops].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    trip: {
      name: newName,
      homeCurrency: source.homeCurrency,
      drivingWindingFactor: source.drivingWindingFactor,
      drivingAvgSpeedKph: source.drivingAvgSpeedKph,
    },
    chapters: source.chapters.map((c) => ({
      sourceId: c.id,
      data: { name: c.name, colour: c.colour, startDate: null, endDate: null, sortOrder: c.sortOrder },
    })),
    stops: source.stops.map((s) => ({
      sourceId: s.id,
      sourceChapterId: s.chapterId,
      data: {
        name: s.name,
        country: s.country,
        countryCode: s.countryCode ?? null,
        region: s.region ?? null,
        lat: s.lat,
        lng: s.lng,
        placeId: s.placeId ?? null,
        timezone: s.timezone,
        arriveDate: null,
        departDate: null,
        nights: s.nights ?? (s.arriveDate && s.departDate ? nightsBetween(s.arriveDate, s.departDate) : 1),
        pinned: false,
        sortOrder: s.sortOrder,
        chapterSortOrder: s.chapterSortOrder,
        notes: s.notes,
        localTravelMode: s.localTravelMode ?? null,
        surprisePlannerId: s.surprisePlannerId ?? null,
        surpriseForIds: s.surpriseForIds ?? null,
        surpriseRevealedAt: s.surpriseRevealedAt ?? null,
      },
    })),
    items: source.items.map((it, idx) => ({
      sourceStopId: it.stopId,
      data: {
        title: it.title,
        category: it.category,
        date: null,
        startTime: null,
        endTime: null,
        booking: null,
        lat: it.lat,
        lng: it.lng,
        countryCode: it.countryCode,
        placeId: it.placeId ?? null,
        businessStatus: it.businessStatus ?? null,
        statusCheckedAt: it.statusCheckedAt ?? null,
        endAddress: it.endAddress ?? null,
        endLat: it.endLat ?? null,
        endLng: it.endLng ?? null,
        endPlaceId: it.endPlaceId ?? null,
        address: it.address,
        link: it.link,
        notes: it.notes,
        openingHours: it.openingHours ?? null,
        tryList: serializeTryList(untickAll(parseTryList(it.tryList))),
        skipped: false,
        sortOrder: idx,
        hiddenFromShares: it.hiddenFromShares ?? false,
        surprisePlannerId: it.surprisePlannerId ?? null,
        surpriseForIds: it.surpriseForIds ?? null,
        surpriseRevealedAt: it.surpriseRevealedAt ?? null,
      },
    })),
    transports: source.transports.map((t, idx) => ({
      sourceFromStopId: t.fromStopId,
      sourceToStopId: t.toStopId,
      sourceAnchorStopId: creationAnchor(t, copyOrder),
      data: {
        mode: t.mode,
        depPlace: t.depPlace,
        arrPlace: t.arrPlace,
        depAt: null,
        arrAt: null,
        reference: null,
        carrier: null, serviceNumber: null, seat: null, terminal: null, gate: null, coach: null, platform: null,
        notes: null,
        depLat: t.depLat,
        depLng: t.depLng,
        arrLat: t.arrLat,
        arrLng: t.arrLng,
        depPlaceId: t.depPlaceId ?? null,
        arrPlaceId: t.arrPlaceId ?? null,
        depCountryCode: t.depCountryCode ?? null,
        depRegion: t.depRegion ?? null,
        arrCountryCode: t.arrCountryCode ?? null,
        arrRegion: t.arrRegion ?? null,
        depTimezone: t.depTimezone ?? null,
        arrTimezone: t.arrTimezone ?? null,
        sortOrder: idx,
        // No reference is copied, so the leg starts at its mode's default: a drive needs no booking.
        bookingState: defaultBookingState(transportBookingSubject(t.mode)),
        bookingStateSet: false,
      },
    })),
    checklistItems: source.checklistItems
      .filter((c) => c.kind !== "PACKING" || c.ownerId === null || c.ownerId === duplicatorId)
      .map((c, idx) => ({
        data: { kind: c.kind, text: c.text, done: false, dueDate: null, assignedToId: null, ownerId: c.ownerId, sortOrder: idx },
      })),
  };
}
