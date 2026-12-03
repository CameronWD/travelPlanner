"use client";

import * as React from "react";
import type { Route } from "next";
import { ArrowRight, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { cn } from "@/lib/cn";
import { AppLink } from "@/components/navigation/app-link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { PlaceCombobox, type PickedPlace } from "@/components/ui/place-combobox";
import { samePlaceText } from "@/lib/place-save";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DIALOG_DESTRUCTIVE_CLASS, DialogClose, DialogFooter } from "@/components/ui/dialog";
import { TRANSPORT_MODE_TILES, TRANSPORT_MODE_META, formatDuration } from "@/lib/transport";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/form-error";
import { formError } from "@/components/ui/action-failure";
import { createTransport, saveTransportWithLayover, updateTransport } from "@/server/actions/transport";
import { driveTimeForEnds, type DriveEnd } from "@/server/actions/drive-time";
import { driveFit, formDriveLine, setArrivalLabel, type DriveTime } from "@/lib/travel-times/drive-fit";
import { resolveEndpointZones, instantToWallTimeInput } from "@/lib/time-display";
import { zonedWallTimeToInstant } from "@/lib/tz";
import { endZones } from "@/lib/leg-zones";
import type { TransportCardTransport } from "./transport-card";
import { HOME_ENDPOINT } from "./transport-endpoints";
import type { CostRow } from "@/server/actions/costs";
import { FormDialog, useFormDirty } from "@/components/ui/form-dialog";
import { PresenceDiv } from "@/components/plan/presence";
import { useMotionTiming } from "@/components/plan/use-motion-timing";
import { useEntityForm } from "@/components/ui/use-entity-form";
import { COST_ERROR_KEYS, InlineCostFields, costSummary } from "@/components/money/cost-fields/inline-cost-fields";
import { FormSection, hasErrorIn } from "@/components/ui/form-section";
import { useCostFields } from "@/components/money/cost-fields/use-cost-fields";
import { seedCostFormState } from "@/lib/money/cost-form-state";
import type { TransportMode } from "@/lib/enum-values";
import type { ReadyLegDraft } from "@/lib/home-journey";
import { fail, type ActionResult } from "@/lib/action-result";
import type { ProposedTransportInput } from "@/lib/booking-import/types";
import { useDraftReporter } from "@/components/ui/use-draft-reporter";
import { AttachmentList, type AttachmentView } from "@/components/trip/attachment-list";
import { AttachmentLinks } from "@/components/trip/attachment-links";
import { LocationCombobox, type LocationValue } from "@/components/trip/location-combobox";
import { NoteThread, type NoteView } from "@/components/trip/note-thread";
import { ReminderList } from "@/components/trip/reminder-list";
import type { ReminderItem } from "@/lib/reminder-about";
import { stopHue } from "@/lib/stop-colours";
import { HUE_CLASSES } from "@/lib/hues";
import { formatDayLabel } from "@/lib/dates";
import { resolveTransportSlot, canSitBeforeFirstStop, creationAnchor, HEAD_SLOT } from "@/lib/transport-anchor";
import { toPatch } from "@/lib/patch";
import { transportClearable } from "@/lib/transport-clearable";
import { BookingStateField, seedFromProposal, useBookingStateField } from "./booking-state-field";
import { NothingToAttachSwitch } from "./nothing-to-attach-switch";
import { hasBookingConfirmation } from "@/lib/booking-confirmation";
import { transportBookingSubject } from "@/lib/booking-state";
import {
  TRANSPORT_DETAIL_KEYS,
  TRANSPORT_DETAIL_MAX,
  transportDetailFields,
  type TransportDetailKey,
} from "@/lib/transport-details";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface EndPick {
  placeId: string;
  lat: number;
  lng: number;
  countryCode?: string;
  region?: string;
}

function nearStop(stop?: StopOption) {
  return stop?.lat != null && stop.lng != null ? { lat: stop.lat, lng: stop.lng } : undefined;
}

function endPick(p: PickedPlace): EndPick {
  return { placeId: p.placeId, lat: p.lat, lng: p.lng, countryCode: p.countryCode, region: p.region };
}

interface SavedEnd {
  wasPlace: boolean;
  text: string | null;
  lat: number | null;
  lng: number | null;
  zone: string | null;
}
type Point = { lat: number; lng: number };

function savedEnds(t: TransportCardTransport | null | undefined): { dep: SavedEnd; arr: SavedEnd } | null {
  if (!t) return null;
  return {
    dep: { wasPlace: !t.fromStopId && !t.depIsHome, text: t.depPlace || null, lat: t.depLat ?? null, lng: t.depLng ?? null, zone: t.depTimezone ?? null },
    arr: { wasPlace: !t.toStopId && !t.arrIsHome, text: t.arrPlace || null, lat: t.arrLat ?? null, lng: t.arrLng ?? null, zone: t.arrTimezone ?? null },
  };
}

const round5 = (n: number) => Math.round(n * 1e5);
const pointKey = (p: Point) => `${round5(p.lat)},${round5(p.lng)}`;
const samePoint = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? a == null && b == null : round5(a) === round5(b);

// The point the save will hold (lib/place-save.ts): a pick's, else the saved one while the text is unchanged.
// Typed text the server geocodes is out of the form's sight, so it has no point here.
function placePoint(value: LocationValue, saved: SavedEnd | null): Point | null {
  if (value.kind === "stop" || value.kind === "home") return null;
  if (value.kind === "place" && value.placeId && value.lat !== undefined && value.lng !== undefined) return { lat: value.lat, lng: value.lng };
  const text = value.kind === "place" ? value.name || null : null;
  return saved && samePlaceText(saved.text, text) && saved.lat != null && saved.lng != null ? { lat: saved.lat, lng: saved.lng } : null;
}

// The end the drive lookup can locate, as the save will hold it (lib/travel-times/hops.ts transportEnds).
function driveEnd(
  value: LocationValue,
  point: string,
  pick: EndPick | null,
  saved: SavedEnd | null,
  savedStopId: string | null,
): DriveEnd | null {
  if (value.kind === "home") return { home: true };
  if (value.kind !== "stop") return placePoint(value, saved);
  if (!point.trim()) return { stopId: value.stopId };
  if (pick) return { lat: pick.lat, lng: pick.lng };
  if (savedStopId !== value.stopId || !saved || !samePlaceText(saved.text, point)) return null;
  return saved.lat != null && saved.lng != null ? { lat: saved.lat, lng: saved.lng } : { stopId: value.stopId };
}

function keepsSavedZone(value: LocationValue, saved: SavedEnd | null): saved is SavedEnd {
  if (!saved?.wasPlace) return false;
  const name = value.kind === "place" ? value.name || null : null;
  if (name && value.kind === "place" && value.placeId && value.lat !== undefined && value.lng !== undefined) {
    return samePoint(saved.lat, value.lat) && samePoint(saved.lng, value.lng);
  }
  return samePlaceText(saved.text, name);
}

function placeEndZone(value: LocationValue, saved: SavedEnd | null, pointZones: Record<string, string | null>): string | null {
  if (value.kind === "stop" || value.kind === "home") return null;
  if (keepsSavedZone(value, saved)) return saved.zone;
  const at = placePoint(value, saved);
  return at ? (pointZones[pointKey(at)] ?? null) : null;
}

export interface StopOption {
  id: string;
  name: string;
  timezone?: string | null;
  /** Position on the plan — drives the context row's hue (stopHue). */
  sortOrder?: number;
  /** Stop's stay dates (YYYY-MM-DD) — feed the context row's date. */
  departDate?: string | null;
  arriveDate?: string | null;
  lat?: number | null;
  lng?: number | null;
}


export interface TransportFormDialogProps {
  tripId: string;
  stops: StopOption[];
  /** When provided, the form is in "edit" mode. */
  transport?: TransportCardTransport | null;
  /** Pre-fill fromStopId. */
  defaultFromStopId?: string;
  /** Pre-fill toStopId. */
  defaultToStopId?: string;
  /** Pre-fill anchorStopId (the slot this leg will render under). */
  defaultAnchorStopId?: string;
  defaultReady?: ReadyLegDraft;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
  /** Fork to create the transport in (null = real plan). */
  forkId?: string | null;
  /** Trip's home currency — used as default for the cost currency picker. */
  homeCurrency?: string;
  /**
   * Existing costs on the transport (edit mode only).
   * When exactly one cost is present, the cost fields are pre-filled from it.
   * When >1 costs are present, the cost fields are hidden (CostEditor is authoritative).
   */
  costs?: CostRow[];
  /**
   * The trip's home base name. When set, a "🏠 {homeBaseName}" option is
   * rendered in the From and To stop selects.
   */
  homeBaseName?: string | null;
  /** Trip's Home base IANA timezone — a Home end's times read in this zone. */
  homeTimezone?: string | null;
  /** Existing attachments for this transport (edit mode only). */
  attachments?: AttachmentView[];
  partnerFiles?: AttachmentView[];
  /** Reminders about this leg (edit mode, real plan only — spec F8). */
  reminders?: ReminderItem[];
  /** Opens Add a Reminder about this leg; omitted on a Fork's leg. */
  onAddReminder?: () => void;
  /** Edit mode only: shows a "Delete leg" button in the footer that calls this. */
  onDelete?: () => void;
  /**
   * Edit mode: this leg is a Home base bookend (ADR 0032). It renders with
   * the Home base card whatever its anchor, so the Position in plan picker —
   * whose every option would do nothing visible — is hidden.
   */
  bookend?: boolean;
  /**
   * The transport's existing notes thread (edit mode only). The leg pill
   * dropped its own notes display when it became a plain strip pill — this
   * keeps the thread reachable from the sheet instead.
   */
  notes?: NoteView[];
  /** Current authenticated user's ID — required by the notes thread. */
  currentUserId?: string;
  /**
   * Create mode only: the day ("YYYY-MM-DD") the leg is added from. Seeds the
   * departure at 09:00 that day; ignored when editing (spec 2026-10-13 D5).
   */
  defaultDate?: string;
  /**
   * Trip settings path. When set and there is no Home base, a hint under the
   * From/To pickers links there (spec 2026-10-13 D6).
   */
  settingsHref?: Route;
  /** Booking import (Proposal mode): seeds a NEW record's fields. Ignored when editing a saved one. */
  initialValues?: Partial<ProposedTransportInput>;
  /** Proposal mode: told the would-be input on every change (live preview). */
  onDraftChange?: (input: ProposedTransportInput) => void;
  /** Proposal mode: replaces the create call; the save button reads "Confirm". */
  onSubmitOverride?: (input: ProposedTransportInput) => Promise<ActionResult>;
  /** Proposal mode: a live preview card shown at the top of the form. */
  preview?: React.ReactNode;
  /** Edit mode: this Transport is already joined to a neighbour, so it offers no layover box. */
  inConnection?: boolean;
}

// ---------------------------------------------------------------------------
// Endpoint name resolution (context row + title)
// ---------------------------------------------------------------------------

function resolveEndpointName(
  stops: StopOption[],
  homeBaseName: string | null | undefined,
  args: { stopId?: string | null; isHome?: boolean | null; place?: string | null },
): string | undefined {
  if (args.isHome) return homeBaseName ?? "Home";
  if (args.stopId) return stops.find((s) => s.id === args.stopId)?.name;
  if (args.place) return args.place;
  return undefined;
}

// ---------------------------------------------------------------------------
// Dialog wrapper
// ---------------------------------------------------------------------------

export function TransportFormDialog({
  tripId,
  stops,
  transport,
  defaultFromStopId,
  defaultToStopId,
  defaultAnchorStopId,
  defaultReady,
  open,
  onOpenChange,
  onSaved,
  forkId,
  homeCurrency,
  costs,
  homeBaseName,
  homeTimezone,
  attachments,
  partnerFiles,
  reminders,
  onAddReminder,
  onDelete,
  bookend,
  notes,
  currentUserId,
  defaultDate,
  settingsHref,
  initialValues,
  onDraftChange,
  onSubmitOverride,
  preview,
  inConnection,
}: TransportFormDialogProps) {
  const toName = transport
    ? resolveEndpointName(stops, homeBaseName, {
        stopId: transport.toStopId,
        isHome: transport.arrIsHome,
        place: transport.arrPlace,
      })
    : resolveEndpointName(stops, homeBaseName, {
        stopId: defaultToStopId === HOME_ENDPOINT ? undefined : defaultToStopId,
        isHome: defaultToStopId === HOME_ENDPOINT,
      });

  const title = transport
    ? `${TRANSPORT_MODE_META[transport.mode].label} to ${toName ?? "…"}`
    : "How are you getting there?";

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      recordId={transport?.id ?? null}
      size="lg"
    >
      <TransportForm
        tripId={tripId}
        stops={stops}
        transport={transport}
        defaultFromStopId={defaultFromStopId}
        defaultToStopId={defaultToStopId}
        defaultAnchorStopId={defaultAnchorStopId}
        defaultReady={defaultReady}
        onClose={() => onOpenChange(false)}
        onSaved={onSaved}
        forkId={forkId}
        homeCurrency={homeCurrency}
        costs={costs}
        homeBaseName={homeBaseName}
        homeTimezone={homeTimezone}
        attachments={attachments}
        partnerFiles={partnerFiles}
        reminders={reminders}
        onAddReminder={onAddReminder}
        onDelete={onDelete}
        bookend={bookend}
        notes={notes}
        currentUserId={currentUserId}
        defaultDate={defaultDate}
        settingsHref={settingsHref}
        initialValues={initialValues}
        onDraftChange={onDraftChange}
        onSubmitOverride={onSubmitOverride}
        preview={preview}
        inConnection={inConnection}
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// Inner form
// ---------------------------------------------------------------------------

interface TransportFormProps {
  tripId: string;
  stops: StopOption[];
  transport?: TransportCardTransport | null;
  defaultFromStopId?: string;
  defaultToStopId?: string;
  defaultAnchorStopId?: string;
  defaultReady?: ReadyLegDraft;
  onClose: () => void;
  onSaved?: () => void;
  forkId?: string | null;
  homeCurrency?: string;
  costs?: CostRow[];
  homeBaseName?: string | null;
  homeTimezone?: string | null;
  attachments?: AttachmentView[];
  partnerFiles?: AttachmentView[];
  /** Reminders about this leg (edit mode, real plan only — spec F8). */
  reminders?: ReminderItem[];
  /** Opens Add a Reminder about this leg; omitted on a Fork's leg. */
  onAddReminder?: () => void;
  onDelete?: () => void;
  bookend?: boolean;
  notes?: NoteView[];
  currentUserId?: string;
  defaultDate?: string;
  settingsHref?: Route;
  initialValues?: Partial<ProposedTransportInput>;
  onDraftChange?: (input: ProposedTransportInput) => void;
  onSubmitOverride?: (input: ProposedTransportInput) => Promise<ActionResult>;
  preview?: React.ReactNode;
  inConnection?: boolean;
}

const SECOND_SERVICE: Record<TransportMode, string> = {
  FLIGHT: "Second flight",
  TRAIN: "Second train",
  BUS: "Second bus",
  FERRY: "Second ferry",
  WALK: "Second walk",
  OTHER: "Second transport",
  CAR: "Second transport",
};

function layoverCopy(mode: TransportMode) {
  const second = SECOND_SERVICE[mode];
  return mode === "FLIGHT"
    ? { box: "This flight includes a layover", place: "Layover at", land: "Land there", noPlace: "Add where the layover is.", noLand: "Add when you land.", second, stays: "Terminal, gate and the first seat stay with the first flight." }
    : { box: "This journey includes a change", place: "Change at", land: "Arrive there", noPlace: "Add where the change is.", noLand: "Add when you arrive there.", second, stays: mode === "TRAIN" ? "Coach, platform and the first seat stay with the first part of the journey." : "The first seat stays with the first part of the journey." };
}

export { HOME_ENDPOINT } from "./transport-endpoints";

function TransportForm({
  tripId,
  stops,
  transport,
  defaultFromStopId,
  defaultToStopId,
  defaultAnchorStopId,
  defaultReady,
  onClose,
  onSaved,
  forkId,
  homeCurrency,
  costs,
  homeBaseName,
  homeTimezone,
  attachments,
  partnerFiles,
  reminders,
  onAddReminder,
  onDelete,
  bookend,
  notes,
  currentUserId,
  defaultDate,
  settingsHref,
  initialValues,
  onDraftChange,
  onSubmitOverride,
  preview,
  inConnection,
}: TransportFormProps) {
  const isEdit = Boolean(transport);
  // Booking import (Proposal mode) seeds a new leg only; a saved leg always wins.
  const proposed = transport ? undefined : initialValues;

  // Determine the single existing cost (if any) for prefill.
  // When >1 costs exist the CostEditor is authoritative — hide the inline fields.
  const singleCost = costs?.length === 1 ? costs[0] : null;
  const hasMultipleCosts = (costs?.length ?? 0) > 1;

  const defaultCurrency = homeCurrency ?? "AUD";

  const ready = transport ? undefined : defaultReady;
  const [mode, setMode] = React.useState<string>(transport?.mode ?? proposed?.mode ?? ready?.mode ?? "FLIGHT");
  const readyPoint: LocationValue | null = ready?.point
    ? {
        kind: "place",
        name: ready.point.name,
        placeId: ready.point.placeId ?? undefined,
        lat: ready.point.lat ?? undefined,
        lng: ready.point.lng ?? undefined,
        countryCode: ready.point.countryCode ?? undefined,
      }
    : null;

  // Derive initial LocationValue for From endpoint
  const initialFrom = React.useMemo((): LocationValue => {
    if (isEdit && transport) {
      if (transport.depIsHome) return { kind: "home" };
      if (transport.fromStopId) {
        const stop = stops.find((s) => s.id === transport.fromStopId);
        return { kind: "stop", stopId: transport.fromStopId, name: stop?.name ?? transport.fromStopId };
      }
      if (transport.depPlace) return { kind: "place", name: transport.depPlace };
      return { kind: "none" };
    }
    // Add mode
    if (proposed?.depIsHome) return { kind: "home" };
    if (proposed?.fromStopId) {
      const stop = stops.find((s) => s.id === proposed.fromStopId);
      return { kind: "stop", stopId: proposed.fromStopId, name: stop?.name ?? proposed.fromStopId };
    }
    if (proposed?.depPlace) return { kind: "place", name: proposed.depPlace };
    if (ready) return ready.direction === "out" ? { kind: "home" } : (readyPoint ?? { kind: "none" });
    if (defaultFromStopId === HOME_ENDPOINT) return { kind: "home" };
    if (defaultFromStopId) {
      const stop = stops.find((s) => s.id === defaultFromStopId);
      return { kind: "stop", stopId: defaultFromStopId, name: stop?.name ?? defaultFromStopId };
    }
    return { kind: "none" };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derive initial LocationValue for To endpoint
  const initialTo = React.useMemo((): LocationValue => {
    if (isEdit && transport) {
      if (transport.arrIsHome) return { kind: "home" };
      if (transport.toStopId) {
        const stop = stops.find((s) => s.id === transport.toStopId);
        return { kind: "stop", stopId: transport.toStopId, name: stop?.name ?? transport.toStopId };
      }
      if (transport.arrPlace) return { kind: "place", name: transport.arrPlace };
      return { kind: "none" };
    }
    // Add mode
    if (proposed?.arrIsHome) return { kind: "home" };
    if (proposed?.toStopId) {
      const stop = stops.find((s) => s.id === proposed.toStopId);
      return { kind: "stop", stopId: proposed.toStopId, name: stop?.name ?? proposed.toStopId };
    }
    if (proposed?.arrPlace) return { kind: "place", name: proposed.arrPlace };
    if (ready) return ready.direction === "home" ? { kind: "home" } : (readyPoint ?? { kind: "none" });
    if (defaultToStopId === HOME_ENDPOINT) return { kind: "home" };
    if (defaultToStopId) {
      const stop = stops.find((s) => s.id === defaultToStopId);
      return { kind: "stop", stopId: defaultToStopId, name: stop?.name ?? defaultToStopId };
    }
    return { kind: "none" };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [fromValue, setFromValue] = React.useState<LocationValue>(initialFrom);
  const [toValue, setToValue] = React.useState<LocationValue>(initialTo);

  // A Stop end can also carry its exact departure/arrival point (the station,
  // airport terminal, pier — spec B3/B4). Seeded from the stored depPlace/
  // arrPlace only when that end actually is a Stop; a Home or place end never
  // shows this field, so there's nothing to seed.
  const [depPoint, setDepPoint] = React.useState(
    transport?.fromStopId && !transport?.depIsHome
      ? (transport.depPlace ?? "")
      : proposed?.fromStopId ? (proposed.depPlace ?? "") : "",
  );
  const [arrPoint, setArrPoint] = React.useState(
    transport?.toStopId && !transport?.arrIsHome
      ? (transport.arrPlace ?? "")
      : proposed?.toStopId ? (proposed.arrPlace ?? "") : "",
  );

  // Re-picking the SAME Stop keeps the point; changing to a different Stop,
  // or away from a Stop entirely (Home/none/place), clears it — the point
  // belongs to the specific Stop selection, not the endpoint in general.
  // A point picked in THIS dialog session; an unchanged save never resends the row's own place.
  const [depPick, setDepPick] = React.useState<EndPick | null>(null);
  const [arrPick, setArrPick] = React.useState<EndPick | null>(null);
  const saved = savedEnds(transport);
  const [pointZones, setPointZones] = React.useState<Record<string, string | null>>(() => {
    const p = ready?.point;
    return p?.lat != null && p.lng != null && p.timezone ? { [pointKey({ lat: p.lat, lng: p.lng })]: p.timezone } : {};
  });
  function lookUpPlaceZone(next: LocationValue, savedEnd: SavedEnd | null) {
    if (next.kind === "stop" || next.kind === "home" || keepsSavedZone(next, savedEnd)) return;
    const at = placePoint(next, savedEnd);
    if (!at || pointKey(at) in pointZones) return;
    import("@/lib/tz-point")
      .then(({ pointTimezone }) => setPointZones((z) => ({ ...z, [pointKey(at)]: pointTimezone(at.lat, at.lng) })))
      .catch(() => {});
  }
  const handleFromChange = (next: LocationValue) => {
    const sameStop = next.kind === "stop" && fromValue.kind === "stop" && next.stopId === fromValue.stopId;
    if (!sameStop) {
      setDepPoint("");
      setDepPick(null);
    }
    lookUpPlaceZone(next, saved?.dep ?? null);
    setFromValue(next);
  };
  const handleToChange = (next: LocationValue) => {
    const sameStop = next.kind === "stop" && toValue.kind === "stop" && next.stopId === toValue.stopId;
    if (!sameStop) {
      setArrPoint("");
      setArrPick(null);
    }
    lookUpPlaceZone(next, saved?.arr ?? null);
    setToValue(next);
  };

  // Position in plan (edit mode). null = untouched: the picker shows the slot
  // the timeline actually renders the leg in (resolveTransportSlot, for the
  // endpoints as they stand) and saving sends the stored anchor back
  // unchanged — an untouched picker never moves the leg (spec 2026-10-04 §D).
  // HEAD_SLOT is the head option's value (Radix Select disallows "" items);
  // it is sent as "" (no anchor).
  const [pickedSlot, setPickedSlot] = React.useState<string | null>(null);
  const liveFromStopId = fromValue.kind === "stop" ? fromValue.stopId : null;
  const liveToStopId = toValue.kind === "stop" ? toValue.stopId : null;
  const storedAnchor = transport?.anchorStopId ?? null;
  const headHolds = canSitBeforeFirstStop({ fromStopId: liveFromStopId, toStopId: liveToStopId }, stops);
  const resolvedSlot = resolveTransportSlot(
    { id: transport?.id ?? "", sortOrder: 0, anchorStopId: storedAnchor, fromStopId: liveFromStopId, toStopId: liveToStopId },
    stops,
  );
  // A picked head that stops holding (the From changed under it) falls back.
  const pickValid = pickedSlot !== null && (pickedSlot !== HEAD_SLOT || headHolds);
  const positionSlot = pickValid && pickedSlot !== null ? pickedSlot : resolvedSlot;

  function anchorForSubmit(): string | undefined {
    if (isEdit) {
      if (!pickValid || pickedSlot === null) return storedAnchor ?? "";
      return pickedSlot === HEAD_SLOT ? "" : pickedSlot;
    }
    // Add mode: the slot the leg was added in, else the slot it would
    // resolve to — every new leg gets a real anchor (spec 2026-10-04 §D).
    return defaultAnchorStopId || (creationAnchor({ fromStopId: liveFromStopId, toStopId: liveToStopId }, stops) ?? undefined);
  }

  // Render the stored instants in the ends' own timezones (P0-1
  // client) — not the device's local timezone — so editing shows back what
  // was typed, even when the device and the leg are in different zones.
  const stopZone = (id: string | null | undefined) => (id ? stops.find((s) => s.id === id)?.timezone : null) ?? null;
  const initialEnds = endZones(transport ?? {}, stopZone);
  const initialZones = resolveEndpointZones(initialEnds.fromTimezone, initialEnds.toTimezone, {
    depIsHome: transport?.depIsHome,
    arrIsHome: transport?.arrIsHome,
    homeTimezone,
  });
  const readyZones = ready
    ? resolveEndpointZones(
        ready.direction === "home" ? (ready.point?.timezone ?? null) : null,
        ready.direction === "out" ? (ready.point?.timezone ?? null) : null,
        { depIsHome: ready.direction === "out", arrIsHome: ready.direction === "home", homeTimezone },
      )
    : null;
  const [depAt, setDepAt] = React.useState(
    proposed?.depAt
      ? proposed.depAt
      : ready && readyZones
      ? instantToWallTimeInput(ready.depAt ? new Date(ready.depAt) : null, readyZones.depTz)
      : !transport && defaultDate
      ? `${defaultDate}T09:00`
      : instantToWallTimeInput(transport?.depAt, initialZones.depTz),
  );
  const [arrAt, setArrAt] = React.useState(
    proposed?.arrAt
      ? proposed.arrAt
      : ready && readyZones
      ? instantToWallTimeInput(ready.arrAt ? new Date(ready.arrAt) : null, readyZones.arrTz)
      : instantToWallTimeInput(transport?.arrAt, initialZones.arrTz),
  );
  const [reference, setReference] = React.useState(transport?.reference ?? proposed?.reference ?? "");
  // Values of fields the current mode hides stay here and are still sent: toPatch clears what is absent.
  const [details, setDetails] = React.useState<Record<TransportDetailKey, string>>(() => {
    const seed = transport ?? proposed;
    return Object.fromEntries(TRANSPORT_DETAIL_KEYS.map((k) => [k, seed?.[k] ?? ""])) as Record<TransportDetailKey, string>;
  });
  const bookingField = useBookingStateField(transportBookingSubject(mode), transport ?? seedFromProposal(proposed), reference);
  const [nothingToAttach, setNothingToAttach] = React.useState(transport?.nothingToAttach ?? false);
  const [notesText, setNotesText] = React.useState(transport?.notes ?? proposed?.notes ?? "");
  const [layoverTicked, setLayoverTicked] = React.useState(false);
  const [layoverPlace, setLayoverPlace] = React.useState("");
  const [layoverPick, setLayoverPick] = React.useState<EndPick | null>(null);
  const [landAt, setLandAt] = React.useState("");
  const [leaveAt, setLeaveAt] = React.useState("");
  const [second, setSecond] = React.useState({ serviceNumber: "", seat: "" });
  const offersLayover = mode !== "CAR" && !inConnection && !onSubmitOverride;
  const withLayover = offersLayover && layoverTicked;
  const stopover = layoverCopy(mode as TransportMode);
  // Car with no times yet shows a drive estimate instead of empty Leaves/
  // Arrives cards; "Add times" reveals them without waiting for a real time.
  const [showTimes, setShowTimes] = React.useState(false);
  // Bumped on every tile pick so the picked tile's content remounts and
  // replays its pop (MOTION.md P13) — even when it was already the mode.
  const [selectedAt, setSelectedAt] = React.useState(0);
  const { t: timing } = useMotionTiming();

  // Inline cost fields: a saved single Cost, else a Proposal's Cost (Booking
  // import), else empty — the rules are lib/money/cost-form-state.ts's (card 2.I).
  const [costSeed] = React.useState(() => seedCostFormState(singleCost, proposed, defaultCurrency));
  const cost = useCostFields(costSeed);
  // Cost starts collapsed behind "+ Add cost" unless a cost already exists.
  const [costAtStart] = React.useState(() => Boolean(singleCost || hasMultipleCosts || proposed?.costMinor !== undefined));
  const [showCost, setShowCost] = React.useState(costAtStart);

  // UI-only state (showTimes, selectedAt, showCost) is not input.
  useFormDirty({ mode, fromValue, toValue, depPoint, arrPoint, pickedSlot, depAt, arrAt, reference, details, bookingState: bookingField.dirtyValues, notesText, cost: cost.dirtyValues, layover: withLayover && { layoverPlace, layoverPick, landAt, leaveAt, second } });

  // The would-be create/update input, exactly as typed.
  function buildInput() {
    const c = cost.payload();

    // depAt/arrAt stay offset-less "YYYY-MM-DDTHH:mm" wall-time strings —
    // we submit the raw datetime-local value exactly as typed; the server
    // converts it to an instant using the endpoint stop's timezone
    // (things-to-fix P0-1). Never coerce these to Date here.
    // Map LocationValue → endpoint fields for From
    const fromFields = (() => {
      switch (fromValue.kind) {
        case "home":
          return { fromStopId: undefined, depIsHome: true, depPlace: undefined };
        case "stop":
          return { fromStopId: fromValue.stopId, depIsHome: false, depPlace: depPoint.trim() || undefined, ...(depPoint.trim() && depPick && { depPlaceId: depPick.placeId, depLat: depPick.lat, depLng: depPick.lng, depCountryCode: depPick.countryCode, depRegion: depPick.region }) };
        case "place":
          return { fromStopId: undefined, depIsHome: false, depPlace: fromValue.name, ...(fromValue.placeId && fromValue.lat !== undefined && fromValue.lng !== undefined && { depPlaceId: fromValue.placeId, depLat: fromValue.lat, depLng: fromValue.lng, depCountryCode: fromValue.countryCode, depRegion: fromValue.region }) };
        default:
          return { fromStopId: undefined, depIsHome: false, depPlace: undefined };
      }
    })();

    // Map LocationValue → endpoint fields for To
    const toFields = (() => {
      switch (toValue.kind) {
        case "home":
          return { toStopId: undefined, arrIsHome: true, arrPlace: undefined };
        case "stop":
          return { toStopId: toValue.stopId, arrIsHome: false, arrPlace: arrPoint.trim() || undefined, ...(arrPoint.trim() && arrPick && { arrPlaceId: arrPick.placeId, arrLat: arrPick.lat, arrLng: arrPick.lng, arrCountryCode: arrPick.countryCode, arrRegion: arrPick.region }) };
        case "place":
          return { toStopId: undefined, arrIsHome: false, arrPlace: toValue.name, ...(toValue.placeId && toValue.lat !== undefined && toValue.lng !== undefined && { arrPlaceId: toValue.placeId, arrLat: toValue.lat, arrLng: toValue.lng, arrCountryCode: toValue.countryCode, arrRegion: toValue.region }) };
        default:
          return { toStopId: undefined, arrIsHome: false, arrPlace: undefined };
      }
    })();

    const input = {
      mode: mode as TransportMode,
      ...fromFields,
      ...toFields,
      depAt: depAt || undefined,
      arrAt: arrAt || undefined,
      reference: reference.trim() || undefined,
      ...Object.fromEntries(TRANSPORT_DETAIL_KEYS.map((k) => [k, details[k].trim() || undefined])) as Record<TransportDetailKey, string | undefined>,
      ...bookingField.payload(),
      notes: notesText.trim() || undefined,
      // A proposed Stop id must never become an anchor: confirmProposal computes it.
      anchorStopId: onSubmitOverride ? undefined : anchorForSubmit(),
      // An invalid Cost is left out of the draft; submit refuses it first.
      ...(c.kind === "ok" && c.fields),
    };
    return input;
  }

  useDraftReporter(onDraftChange, buildInput);

  function missingLayover() {
    const missing = {
      ...(!layoverPlace.trim() && { layoverPlace: [stopover.noPlace] }),
      ...(!landAt && { layoverLandAt: [stopover.noLand] }),
      ...(!leaveAt && { layoverLeaveAt: ["Add when you leave."] }),
    };
    return Object.keys(missing).length > 0 ? missing : null;
  }

  function layoverInput() {
    return {
      place: layoverPlace.trim(),
      ...(layoverPick && { placeId: layoverPick.placeId, lat: layoverPick.lat, lng: layoverPick.lng }),
      landAt,
      leaveAt,
      ...(second.serviceNumber.trim() && { serviceNumber: second.serviceNumber.trim() }),
      ...(second.seat.trim() && { seat: second.seat.trim() }),
    };
  }

  const { errors, isPending, onSubmit } = useEntityForm({
    submit: async () => {
      const c = cost.payload();
      const missing = withLayover ? missingLayover() : null;
      if (c.kind === "invalid" || missing) return fail({ ...(c.kind === "invalid" && c.errors), ...missing });
      const input = buildInput();
      if (onSubmitOverride) return onSubmitOverride(input);
      if (withLayover) {
        const target = isEdit && transport ? { transportId: transport.id } : forkId ? { tripId, forkId } : { tripId };
        return saveTransportWithLayover(target, input, layoverInput());
      }
      return isEdit && transport
        ? updateTransport(transport.id, toPatch(input, transportClearable(input)))
        : createTransport(tripId, input, forkId ?? undefined);
    },
    onClose,
    onSaved,
  });

  // Soft date-order warning: compare real instants in the *currently
  // selected* endpoints' timezones, not the raw datetime-local strings — a
  // cross-zone leg can have an earlier wall-clock arrival string while still
  // landing later in absolute time (things-to-fix P0-1).
  const currentEnds = endZones(
    {
      fromStopId: liveFromStopId,
      toStopId: liveToStopId,
      depTimezone: placeEndZone(fromValue, saved?.dep ?? null, pointZones),
      arrTimezone: placeEndZone(toValue, saved?.arr ?? null, pointZones),
    },
    stopZone,
  );
  const currentZones = resolveEndpointZones(currentEnds.fromTimezone, currentEnds.toTimezone, {
    depIsHome: fromValue.kind === "home",
    arrIsHome: toValue.kind === "home",
    homeTimezone,
  });
  const depInstant = depAt ? zonedWallTimeToInstant(depAt.slice(0, 10), depAt.slice(11, 16), currentZones.depTz) : null;
  const arrInstant = arrAt ? zonedWallTimeToInstant(arrAt.slice(0, 10), arrAt.slice(11, 16), currentZones.arrTz) : null;

  // The context row + Leaves/Arrives labels read the *currently selected*
  // endpoints, not the initial props — picking a different stop from "Change
  // the stops" updates them live.
  const fromStopRecord = fromValue.kind === "stop" ? stops.find((s) => s.id === fromValue.stopId) : undefined;
  const toStopRecord = toValue.kind === "stop" ? stops.find((s) => s.id === toValue.stopId) : undefined;
  const fromName =
    fromValue.kind === "home" ? (homeBaseName ?? "Home") : fromValue.kind !== "none" ? fromValue.name : undefined;
  const toName =
    toValue.kind === "home" ? (homeBaseName ?? "Home") : toValue.kind !== "none" ? toValue.name : undefined;
  const showContextRow =
    fromValue.kind === "stop" || fromValue.kind === "home" || toValue.kind === "stop" || toValue.kind === "home";
  const contextDate = fromStopRecord?.departDate ?? toStopRecord?.arriveDate ?? undefined;
  const hasStopError = Boolean(errors.fromStopId?.[0] || errors.toStopId?.[0]);
  const hasJourneyError = hasErrorIn(errors, ["fromStopId", "toStopId", "depAt", "arrAt", "layoverPlace", "layoverLandAt", "layoverLeaveAt"]);
  const hasDetailsError = hasErrorIn(errors, [...TRANSPORT_DETAIL_KEYS, "reference"]);
  const hasMoreError = hasErrorIn(errors, ["anchorStopId", "bookingState", "bookBy", "notes"]);
  const detailFields = transportDetailFields(mode as TransportMode);
  // With a layover the first seat moves up beside its number, so both flights read number then seat.
  const shownDetails = withLayover
    ? detailFields.filter((f) => f.key !== "seat").flatMap((f) => (f.key === "serviceNumber" ? [f, ...detailFields.filter((g) => g.key === "seat")] : [f]))
    : detailFields;
  // The submit button lives in DialogFooter, outside this <form> (see below —
  // NoteThread needs to sit between them without nesting inside the <form>
  // itself), so it's wired back in via the `form` attribute instead of DOM
  // containment.
  const formId = React.useId();
  const landErrorId = React.useId();
  const leaveErrorId = React.useId();

  const showLeavesArrives = mode !== "CAR" || Boolean(depAt) || Boolean(arrAt) || showTimes;

  // The drive's Travel time is looked up for its ends only, so typing a time never asks again.
  const fromDriveEnd = driveEnd(fromValue, depPoint, depPick, saved?.dep ?? null, transport?.fromStopId ?? null);
  const toDriveEnd = driveEnd(toValue, arrPoint, arrPick, saved?.arr ?? null, transport?.toStopId ?? null);
  const driveKey =
    (mode === "CAR" || mode === "WALK") && !onSubmitOverride && showLeavesArrives && fromDriveEnd && toDriveEnd &&
    !("lat" in fromDriveEnd && "lat" in toDriveEnd && pointKey(fromDriveEnd) === pointKey(toDriveEnd))
      ? JSON.stringify([mode, fromDriveEnd, toDriveEnd])
      : null;
  const [driveReply, setDriveReply] = React.useState<{ key: string; drive: DriveTime | null } | null>(null);
  React.useEffect(() => {
    if (!driveKey) return;
    let current = true;
    const [legMode, from, to] = JSON.parse(driveKey) as ["CAR" | "WALK", DriveEnd, DriveEnd];
    React.startTransition(async () => {
      const drive = await driveTimeForEnds(tripId, forkId ?? null, from, to, ...(legMode === "WALK" ? (["WALK"] as const) : [])).catch(() => null);
      if (current) setDriveReply({ key: driveKey, drive });
    });
    return () => {
      current = false;
    };
  }, [driveKey, tripId, forkId]);
  const drivePending = driveKey !== null && driveReply?.key !== driveKey;
  const drive = driveKey !== null && driveReply?.key === driveKey ? driveReply.drive : null;
  const fit = drive ? driveFit(drive, depInstant, arrInstant) : null;
  const suggestedArrAt = fit?.arriveAt ? instantToWallTimeInput(fit.arriveAt, currentZones.arrTz) : null;

  const stopsCombo = (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* The point sits outside the Field so it never takes the end's id or its stop error. */}
      <div data-pair="from" className="flex flex-col gap-2">
        <Field label="From" error={errors.fromStopId?.[0]}>
          <LocationCombobox
            label="From"
            value={fromValue}
            onChange={handleFromChange}
            stops={stops}
            homeBaseName={homeBaseName}
            disabled={isPending}
            data-testid="from-combobox"
          />
        </Field>
        {fromValue.kind === "stop" && (
          <PlaceCombobox
            kind="venue"
            value={depPoint}
            onValueChange={(t) => {
              setDepPoint(t);
              setDepPick(null);
            }}
            onPick={(p) => setDepPick(endPick(p))}
            rankNear={nearStop(fromStopRecord)}
            placeholder="e.g. Gare du Nord, optional"
            aria-label="Departure point"
            disabled={isPending}
          />
        )}
      </div>

      <div data-pair="to" className="flex flex-col gap-2">
        <Field label="To" error={errors.toStopId?.[0]}>
          <LocationCombobox
            label="To"
            value={toValue}
            onChange={handleToChange}
            stops={stops}
            homeBaseName={homeBaseName}
            disabled={isPending}
            data-testid="to-combobox"
          />
        </Field>
        {toValue.kind === "stop" && (
          <PlaceCombobox
            kind="venue"
            value={arrPoint}
            onValueChange={(t) => {
              setArrPoint(t);
              setArrPick(null);
            }}
            onPick={(p) => setArrPick(endPick(p))}
            rankNear={nearStop(toStopRecord)}
            placeholder="e.g. St Pancras, optional"
            aria-label="Arrival point"
            disabled={isPending}
          />
        )}
      </div>
      {/* Only when the leg actually touches Home base (final review F4). */}
      {homeBaseName == null && settingsHref && (fromValue.kind === "home" || toValue.kind === "home") && (
        <p className="text-[13px] font-semibold text-muted-foreground sm:col-span-2">
          No Home base yet. Set one in{" "}
          <AppLink href={settingsHref} className="underline">
            Trip settings
          </AppLink>{" "}
          to add flights from home.
        </p>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {preview && <div data-testid="proposal-preview">{preview}</div>}
      <form id={formId} onSubmit={onSubmit} className="contents">
        {/* Context row: from-stop pill → to-stop pill, plus the change date */}
        {showContextRow && (
          <div data-testid="leg-context" className="flex items-center gap-2">
            <span
              className={cn(
                "whitespace-nowrap shrink-0 rounded-full border-2 border-border px-2.5 text-xs font-extrabold",
                HUE_CLASSES[stopHue(fromStopRecord?.sortOrder ?? 0)].fill,
              )}
            >
              {fromName}
            </span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            <span
              className={cn(
                "whitespace-nowrap shrink-0 rounded-full border-2 border-border px-2.5 text-xs font-extrabold",
                HUE_CLASSES[stopHue(toStopRecord?.sortOrder ?? 0)].fill,
              )}
            >
              {toName}
            </span>
            {contextDate && (
              <span className="ml-auto text-xs font-semibold text-muted-foreground">
                {formatDayLabel(contextDate)}
              </span>
            )}
          </div>
        )}

        {/* Mode grid */}
        <div>
          <div role="radiogroup" aria-label="Mode" className="grid grid-cols-3 gap-2 sm:grid-cols-7">
            {TRANSPORT_MODE_TILES.map((m) => {
              const TileIcon = m.icon;
              const selected = mode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isPending}
                  onClick={() => {
                    setMode(m.value);
                    setSelectedAt((n) => n + 1);
                  }}
                  className={cn(
                    "pressable flex h-[52px] items-center justify-center gap-2 rounded-[14px] border-2 border-border text-sm font-extrabold",
                    selected ? "bg-coral text-on-accent shadow-hard-1" : "bg-card",
                  )}
                >
                  <span
                    key={`${m.value}-${selected ? selectedAt : 0}`}
                    className={cn("inline-flex items-center gap-2", selected && selectedAt > 0 && "tp-pop")}
                  >
                    <TileIcon className="size-4" aria-hidden="true" />
                    {m.label}
                  </span>
                </button>
              );
            })}
          </div>
          {errors.mode?.[0] && (
            <p className="mt-1.5 text-sm font-medium text-destructive">{errors.mode?.[0]}</p>
          )}
        </div>

        <FormSection title="Journey" defaultOpen forceOpen={hasJourneyError}>
          {/* From / To — collapsed once the context row already says where the
              leg runs, so create mode with both endpoints preset doesn't repeat
              itself. */}
          {!isEdit && defaultFromStopId && defaultToStopId ? (
            <details open={hasStopError}>
              <summary className="tap-target cursor-pointer text-[13px] font-semibold text-muted-foreground">
                Change the stops
              </summary>
              <div className="mt-2">{stopsCombo}</div>
            </details>
          ) : (
            stopsCombo
          )}

          {/* Leaves / Arrives — or, for a timeless Car leg, the drive estimate.
              MOTION.md P13: Car folds the times away (height, 180ms) and the estimate rises in. */}
          <AnimatePresence initial={false}>
            {showLeavesArrives && (
              <PresenceDiv
                key="times"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1, transition: timing({ duration: 0.18 }) }}
                exit={{ height: 0, opacity: 0, transition: timing({ duration: 0.18 }, "exit") }}
                className="overflow-hidden"
              >
                {/* A native datetime-local value is ~190px wide; two half-width boxes
                    clip it on a 360–390 phone (LA-120), so they stack until 430px. */}
                <div className="grid grid-cols-1 gap-2 min-[430px]:grid-cols-2">
                  <div className="rounded-[14px] border-2 border-border bg-card px-3 py-2">
                    <label htmlFor="transport-dep-at" className="block text-[11px] font-semibold text-muted-foreground">
                      Leaves {fromName}
                    </label>
                    <Input
                      id="transport-dep-at"
                      type="datetime-local"
                      value={depAt}
                      onChange={(e) => setDepAt(e.target.value)}
                      disabled={isPending}
                      invalid={Boolean(errors.depAt?.[0])}
                      className="h-auto border-0 bg-transparent p-0 text-[17px] font-extrabold tabular-nums shadow-none focus-visible:translate-x-0 focus-visible:translate-y-0 focus-visible:shadow-none"
                    />
                    {errors.depAt?.[0] && (
                      <p className="mt-1 text-xs font-medium text-destructive">{errors.depAt?.[0]}</p>
                    )}
                  </div>
                  <div className="rounded-[14px] border-2 border-border bg-card px-3 py-2">
                    <label htmlFor="transport-arr-at" className="block text-[11px] font-semibold text-muted-foreground">
                      Arrives {toName}
                    </label>
                    <Input
                      id="transport-arr-at"
                      type="datetime-local"
                      value={arrAt}
                      onChange={(e) => setArrAt(e.target.value)}
                      disabled={isPending}
                      invalid={Boolean(errors.arrAt?.[0])}
                      className="h-auto border-0 bg-transparent p-0 text-[17px] font-extrabold tabular-nums shadow-none focus-visible:translate-x-0 focus-visible:translate-y-0 focus-visible:shadow-none"
                    />
                    {errors.arrAt?.[0] && (
                      <p className="mt-1 text-xs font-medium text-destructive">{errors.arrAt?.[0]}</p>
                    )}
                  </div>
                </div>
                {/* Room is kept while the lookup is out, so the line lands without moving the form. */}
                {(drivePending || fit) && (
                  <div
                    data-drive-time
                    className={cn("mt-2 flex flex-col items-start gap-1", drivePending && (depAt ? "min-h-11" : "min-h-5"))}
                  >
                    {fit && (
                      <p className="text-[13px] font-semibold leading-5 tabular-nums text-muted-foreground">{formDriveLine(fit)}</p>
                    )}
                    {fit?.arriveAt && suggestedArrAt && suggestedArrAt !== arrAt && (
                      <button
                        type="button"
                        className="tap-target text-[13px] font-bold leading-5 text-coral-text"
                        onClick={() => setArrAt(suggestedArrAt)}
                        disabled={isPending}
                      >
                        {setArrivalLabel(fit.arriveAt, currentZones.arrTz, depAt.slice(0, 10))}
                      </button>
                    )}
                  </div>
                )}
              </PresenceDiv>
            )}
          </AnimatePresence>
          {!showLeavesArrives && (
            <div className="tp-rise-in flex items-center justify-between gap-2 rounded-[14px] border-2 border-border bg-card px-3 py-2 text-sm text-muted-foreground">
              <span>
                {transport?.driveEstimate
                  ? `${transport.driveEstimate.estimated ? "~" : ""}${formatDuration(transport.driveEstimate.minutes)} · ${transport.driveEstimate.roadKm} km${transport.driveEstimate.estimated ? " (estimated)" : ""}`
                  : "The drive estimate will show once it’s saved."}
              </span>
              <button
                type="button"
                className="tap-target text-sm font-bold text-coral-text"
                onClick={() => setShowTimes(true)}
              >
                Add times
              </button>
            </div>
          )}

          {offersLayover && (
            <Checkbox
              label={stopover.box}
              strike={false}
              checked={layoverTicked}
              onChange={(e) => setLayoverTicked(e.target.checked)}
              disabled={isPending}
              className="font-bold"
            />
          )}
          {withLayover && (
            <div data-group="layover" className="tp-rise-in ml-3 flex flex-col gap-3 border-l-2 border-border pl-4">
              <Field label={stopover.place} required error={errors.layoverPlace?.[0]}>
                <PlaceCombobox
                  kind="venue"
                  value={layoverPlace}
                  onValueChange={(t) => {
                    setLayoverPlace(t);
                    setLayoverPick(null);
                  }}
                  onPick={(p) => setLayoverPick(endPick(p))}
                  placeholder="e.g. Bangkok (BKK)"
                  aria-label={stopover.place}
                  disabled={isPending}
                />
              </Field>
              <div className="grid grid-cols-1 gap-2 min-[430px]:grid-cols-2">
                {([
                  { id: "transport-land-at", label: stopover.land, value: landAt, set: setLandAt, error: errors.layoverLandAt?.[0], errorId: landErrorId },
                  { id: "transport-leave-at", label: "Leave", value: leaveAt, set: setLeaveAt, error: errors.layoverLeaveAt?.[0], errorId: leaveErrorId },
                ] as const).map((f) => (
                  <div key={f.id} className="rounded-[14px] border-2 border-border bg-card px-3 py-2">
                    <label htmlFor={f.id} className="block text-[11px] font-semibold text-muted-foreground">
                      {f.label}
                      <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
                    </label>
                    <Input
                      id={f.id}
                      type="datetime-local"
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      disabled={isPending}
                      aria-label={f.label}
                      aria-required
                      invalid={Boolean(f.error)}
                      aria-describedby={f.error ? f.errorId : undefined}
                      className="h-auto border-0 bg-transparent p-0 text-[17px] font-extrabold tabular-nums shadow-none focus-visible:translate-x-0 focus-visible:translate-y-0 focus-visible:shadow-none"
                    />
                    {f.error && (
                      <p id={f.errorId} className="mt-1 text-xs font-medium text-destructive">{f.error}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Soft date-order warning */}
          {depInstant && arrInstant && depInstant >= arrInstant && (
            <Badge
              role="status"
              variant="warning"
              className="flex w-fit items-center gap-1 text-xs"
            >
              Departure is on or after arrival. Double-check these times.
            </Badge>
          )}
        </FormSection>

        <FormSection title="Travel details" defaultOpen forceOpen={hasDetailsError}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {shownDetails.map((f) => (
              <React.Fragment key={f.key}>
                <Field label={f.label} error={errors[f.key]?.[0]}>
                  <Input
                    value={details[f.key]}
                    onChange={(e) => setDetails((d) => ({ ...d, [f.key]: e.target.value }))}
                    maxLength={TRANSPORT_DETAIL_MAX}
                    disabled={isPending}
                  />
                </Field>
                {withLayover && f.key === "seat" && (
                  <>
                    <Field label={`${stopover.second} number`}>
                      <Input
                        value={second.serviceNumber}
                        onChange={(e) => setSecond((s) => ({ ...s, serviceNumber: e.target.value }))}
                        maxLength={TRANSPORT_DETAIL_MAX}
                        disabled={isPending}
                      />
                    </Field>
                    <Field label={`${stopover.second} seat`}>
                      <Input
                        value={second.seat}
                        onChange={(e) => setSecond((s) => ({ ...s, seat: e.target.value }))}
                        maxLength={TRANSPORT_DETAIL_MAX}
                        disabled={isPending}
                      />
                    </Field>
                    <p className="text-xs text-muted-foreground sm:col-span-2">{stopover.stays}</p>
                  </>
                )}
              </React.Fragment>
            ))}
            <Field label="Booking ref · only people on the trip see this" error={errors.reference?.[0]}>
              <Input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. BA0123 or ABC123"
                disabled={isPending}
              />
            </Field>
          </div>
        </FormSection>

        {hasMultipleCosts ? null : showCost ? (
          <FormSection title="Cost" summary={costSummary(cost.state)} defaultOpen={!costAtStart} forceOpen={hasErrorIn(errors, COST_ERROR_KEYS)}>
            <InlineCostFields
              {...cost.fieldProps}
              hasMultipleCosts={hasMultipleCosts}
              errors={errors}
              disabled={isPending}
              paired
              inSection
            />
          </FormSection>
        ) : (
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Cost</span>
            <button
              type="button"
              className="tap-target text-sm font-bold text-coral-text"
              onClick={() => setShowCost(true)}
            >
              + Add cost
            </button>
          </div>
        )}

        <FormSection title="More" forceOpen={hasMoreError}>
          {/* Edit mode only, and not for a Home base bookend (it sits with the
              Home base card whatever its anchor). Opens on the slot the
              timeline renders the leg in; the head is only offered where a
              null anchor really lands there. */}
          {isEdit && !bookend && stops.length > 0 && (
            <Field label="Position in plan">
              <Select value={positionSlot} onValueChange={setPickedSlot} disabled={isPending}>
                <SelectTrigger aria-label="Position in plan">
                  <SelectValue placeholder="Select position" />
                </SelectTrigger>
                <SelectContent>
                  {headHolds && <SelectItem value={HEAD_SLOT}>Before {stops[0].name}</SelectItem>}
                  {stops.map((stop) => (
                    <SelectItem key={stop.id} value={stop.id}>
                      After {stop.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {/* Booking state (CONTEXT.md): a tentative leg is To book; a typed reference implies Booked until the Traveller picks. */}
          <BookingStateField field={bookingField} errors={errors} disabled={isPending} />

          {/* Notes */}
          <Field label="Notes" error={errors.notes?.[0]}>
            <Textarea
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Any notes about this leg…"
              disabled={isPending}
            />
          </Field>

          {/* Attachments */}
          <Field label="Attachments">
            {transport?.id ? (
              <>
                <AttachmentList
                  tripId={tripId}
                  targetType="TRANSPORT"
                  targetId={transport.id}
                  attachments={attachments ?? []}
                  compact
                />
                <AttachmentLinks attachments={partnerFiles ?? []} />
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Save this transport first, then reopen it to attach files.
              </p>
            )}
          </Field>
          {!forkId && transport?.id && bookingField.shown === "BOOKED" && (nothingToAttach || !hasBookingConfirmation([...(attachments ?? []), ...(partnerFiles ?? [])].map((a) => a.id))) && (
            <NothingToAttachSwitch kind="TRANSPORT" id={transport.id} value={nothingToAttach} onChange={setNothingToAttach} />
          )}

          {isEdit && transport && (reminders || onAddReminder) && (
            <Field label="Reminders">
              <ReminderList reminders={reminders ?? []} onAdd={onAddReminder} />
            </Field>
          )}
        </FormSection>

        <FormError>{formError(errors)}</FormError>
      </form>

      {/* The transport's collaborative notes thread (edit mode only) — kept
          reachable here since the leg pill no longer shows it (Task 13).
          Rendered OUTSIDE the <form> above: NoteThread has its own <form> for
          adding a note, and a nested <form> bubbles its submit into the
          outer one — posting a note would also save the leg and close the
          sheet (and React logs a DOM-nesting warning for it). */}
      {isEdit && transport && currentUserId && (
        <NoteThread
          inline
          tripId={tripId}
          targetType="TRANSPORT"
          targetId={transport.id}
          notes={notes ?? []}
          currentUserId={currentUserId}
        />
      )}

      <DialogFooter>
        {isEdit && onDelete && (
          <Button
            type="button"
            variant="outline"
            className={DIALOG_DESTRUCTIVE_CLASS}
            onClick={onDelete}
            disabled={isPending}
          >
            <Trash2 aria-hidden="true" />
            Delete leg
          </Button>
        )}
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isPending}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" form={formId} variant="primary" loading={isPending}>
          {onSubmitOverride ? "Confirm" : isEdit ? "Save" : `Add ${TRANSPORT_MODE_META[mode as TransportMode].label.toLowerCase()}`}
        </Button>
      </DialogFooter>
    </div>
  );
}
