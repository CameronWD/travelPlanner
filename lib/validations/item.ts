import { z } from "zod";
import { categorySchema } from "@/lib/validations/category";
import { safeWebHref } from "@/lib/url";
import { CURRENCY_CODES } from "@/lib/money/currencies";
import { MAX_AMOUNT_MINOR, paidAtDateOnlySchema, paidCurrencySchema } from "@/lib/validations/cost";
import { bookingStateSchema, costSettlementSchema } from "@/lib/enums";
import { hhmm, isoDate, placeId } from "@/lib/validations/primitives";
import { startFromSlot } from "@/lib/slot-time";
import { arriveByMinutesSchema, bookBySchema, checkSlotFields, refundableSchema, slotTimeSchema } from "@/lib/validations/planning";
import { openingHoursSchema } from "@/lib/validations/opening-hours";
import { tryListInputSchema } from "@/lib/validations/try-list";

/**
 * Zod schema for creating or updating an Item.
 *
 * Time-dropping rule: if times are provided but no date, the times are silently
 * dropped (transformed to undefined). Times are only meaningful when scheduled.
 *
 * Refinements:
 *  - arriveByMinutes needs a slotTime (checkSlotFields).
 *  - A dated Item with a slot and no start starts at slot − arrive-by (startFromSlot).
 *  - If endTime is set, startTime must also be set.
 *  - endTime must be >= startTime (lexicographic comparison is valid for HH:MM).
 */
export const itemSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(140, "Title must be 140 characters or fewer"),
    category: categorySchema,
    // Empty string → undefined (no stop assigned)
    stopId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === "" ? undefined : v)),
    // Empty string → undefined (unscheduled)
    date: z
      .union([isoDate, z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? undefined : v)),
    // Empty string → undefined
    startTime: z
      .union([hhmm, z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? undefined : v)),
    endTime: z
      .union([hhmm, z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? undefined : v)),
    address: z.string().trim().optional(),
    /** CONTEXT.md "Ends at": where it finishes when that is not where it starts. endLat/endLng only come with a picked endPlaceId (refined below). */
    endAddress: z.string().trim().optional(),
    endPlaceId: placeId.optional(),
    endLat: z.number().min(-90).max(90).optional(),
    endLng: z.number().min(-180).max(180).optional(),
    // Only accept links that resolve to a safe http(s) address. Rejects
    // javascript:/data: scheme links that would otherwise be a stored XSS
    // vector when rendered into an href for the other traveller.
    link: z
      .string()
      .trim()
      .optional()
      .refine((v) => v == null || v === "" || safeWebHref(v) !== null, {
        message: "Link must be a valid web address (http/https)",
      }),
    booking: z.string().trim().optional(),
    /** CONTEXT.md "Booking state". Omitted = derived from `booking` (create) or kept (update) — lib/booking-state-patch.ts. */
    bookingState: bookingStateSchema.optional(),
    /** The day it should be booked by; only while To book (lib/booking-state-patch.ts refuses it otherwise). */
    bookBy: bookBySchema.optional(),
    /**
     * CONTEXT.md "Slot time" (R3): the ticket's time ("" = none, like startTime),
     * how early to be there, and whether the ticket is refundable (omitted /
     * cleared = not known). Kept without a date: a Wishlist idea may hold a ticket.
     */
    slotTime: z
      .union([slotTimeSchema, z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? undefined : v)),
    arriveByMinutes: arriveByMinutesSchema.optional(),
    refundable: refundableSchema.optional(),
    notes: z.string().trim().optional(),
    /** A picked Google place; lat/lng/countryCode only come with it (refined below). */
    placeId: placeId.optional(),
    businessStatus: z.enum(["OPERATIONAL", "CLOSED_TEMPORARILY", "CLOSED_PERMANENTLY"]).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    countryCode: z.string().trim().regex(/^[a-zA-Z]{2}$/, "Country code must be two letters").transform((c) => c.toLowerCase()).optional(),
    /** CONTEXT.md "Share link" — never leaves via a share link (ADR 0051 floor); still fully visible to every Traveller. Omitted = false. */
    hiddenFromShares: z.boolean().optional(),
    /** CONTEXT.md "Unplanned" — written on update only for an Item added through the quick add; never on create. */
    unplanned: z.boolean().optional(),
    /**
     * CONTEXT.md "Surprise" — who the Item is a surprise for, from the form's "Surprise for…".
     * Omitted = leave the Surprise alone; non-empty = set it; empty on a live Surprise = reveal it.
     */
    surpriseForIds: z.array(z.string()).optional(),
    /** CONTEXT.md "Opening hours" — the place's weekly hours, seasons and closed dates. Omitted = keep; a PATCH null clears. */
    openingHours: openingHoursSchema.optional(),
    /**
     * CONTEXT.md "Try list" — the entries in order; an id keeps an entry and its
     * tick (lib/try-list.ts applyTryListInput). Omitted = keep; a PATCH null clears.
     */
    tryList: tryListInputSchema.optional(),

    // --- Inline cost fields (all optional) ---

    /** Cost in minor units (e.g. cents). Integer. */
    costMinor: z
      .number()
      .int("Cost must be a whole number in minor units")
      .min(0, "Cost must be 0 or greater")
      .max(MAX_AMOUNT_MINOR, "Amount is too large")
      .optional(),

    /** ISO 4217 currency code. Required when costMinor is set. */
    currency: z
      .string()
      .length(3, "Currency must be a 3-letter ISO 4217 code")
      .toUpperCase()
      .refine((c) => CURRENCY_CODES.includes(c), {
        message: "Unsupported currency code",
      })
      .optional(),

    /** Amount paid, in minor units. Optional. */
    paidMinor: z
      .number()
      .int("Paid amount must be a whole number in minor units")
      .min(0, "Paid amount must be 0 or greater")
      .max(MAX_AMOUNT_MINOR, "Amount is too large")
      .nullable()
      .optional(),

    /** ISO date string for when the cost was paid. Optional. */
    paidAt: paidAtDateOnlySchema.nullable().optional(),
    paidCurrency: paidCurrencySchema,
    /** CONTEXT.md "Settlement" for the inline cost. Omitted = leave as is (BEFORE on create). */
    settlement: costSettlementSchema.optional(),
  })
  // An arrive-by margin needs a slot time (lib/validations/planning.ts).
  .superRefine(checkSlotFields)
  // Drop times when no date is set (the slot is the ticket's fact and stays).
  // With a date and no start, a slot sets it: slot − arrive-by (R3,
  // startFromSlot), here so the end-time refines below see that start.
  .transform((data) => {
    if (!data.date) {
      return { ...data, startTime: undefined, endTime: undefined };
    }
    return { ...data, startTime: startFromSlot(data) ?? undefined };
  })
  .refine(
    (data) => {
      // endTime without startTime is invalid
      if (data.endTime && !data.startTime) return false;
      return true;
    },
    {
      message: "Start time is required when an end time is set",
      path: ["startTime"],
    },
  )
  .refine(
    (data) => {
      // endTime must be >= startTime
      if (data.startTime && data.endTime && data.endTime < data.startTime) {
        return false;
      }
      return true;
    },
    {
      message: "End time must be on or after start time",
      path: ["endTime"],
    },
  )
  .refine((data) => data.placeId != null || (data.lat === undefined && data.lng === undefined), {
    message: "Coordinates only come with a picked place",
    path: ["lat"],
  })
  .refine((data) => data.endPlaceId != null || (data.endLat === undefined && data.endLng === undefined), {
    message: "Coordinates only come with a picked place",
    path: ["endLat"],
  })
  // A Cost cannot be paid without a paid amount (ADR 0037). == null (not
  // === undefined) because paidMinor is nullable, and this must catch both:
  // an explicit `null` (paidMinor cleared) and an absent `undefined`
  // (paidMinor never set, e.g. a fresh create).
  .refine((data) => !(data.paidAt && data.paidMinor == null), {
    message: "Enter what you paid",
    path: ["paidMinor"],
  });

/** The type callers pass in (pre-transform, all optional fields truly optional). */
export type ItemInput = z.input<typeof itemSchema>;

/**
 * Returns true when an item is scheduled (has a date).
 * An item is UNSCHEDULED (wishlist) iff date == null/undefined.
 */
export function isScheduled(item: { date?: string | null }): boolean {
  return item.date != null && item.date !== "";
}
