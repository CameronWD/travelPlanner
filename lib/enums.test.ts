import { describe, expect, it } from "vitest";
import {
  BUY_STATES,
  CHECKLIST_KINDS,
  COST_OWNER_TYPES,
  FEEDBACK_STATUSES,
  MEMBER_ROLES,
  REVIEW_PERMISSIONS,
  TARGET_TYPES,
  TRANSPORT_MODES,
  VOTE_LEVELS,
  buyStateSchema,
  checklistKindSchema,
  costOwnerTypeSchema,
  memberRoleSchema,
  reviewPermissionSchema,
  targetTypeSchema,
  transportModeSchema,
  voteLevelSchema,
} from "@/lib/enums";
import * as enumValues from "@/lib/enum-values";
import * as enumsModule from "@/lib/enums";

describe("enums", () => {
  it("re-exports the very same values as lib/enum-values (spec 2026-10-06 §R)", () => {
    expect(enumsModule.TRANSPORT_MODES).toBe(enumValues.TRANSPORT_MODES);
    expect(enumsModule.isOnTrip).toBe(enumValues.isOnTrip);
  });

  it("defines the transport modes", () => {
    expect(TRANSPORT_MODES).toEqual([
      "FLIGHT",
      "TRAIN",
      "BUS",
      "CAR",
      "FERRY",
      "WALK",
      "OTHER",
    ]);
  });

  it("defines the cost owner types", () => {
    expect(COST_OWNER_TYPES).toEqual([
      "TRANSPORT",
      "ACCOMMODATION",
      "ITEM",
      "OTHER",
    ]);
  });

  it("defines the vote levels", () => {
    expect(VOTE_LEVELS).toEqual(["MUST", "KEEN", "MEH"]);
  });

  it("defines the checklist kinds", () => {
    expect(CHECKLIST_KINDS).toEqual(["PRETRIP", "PACKING", "SHOPPING"]);
  });

  it("defines the buy states", () => {
    expect(BUY_STATES).toEqual(["NEEDED", "BOUGHT"]);
    expect(buyStateSchema.safeParse("NEEDED").success).toBe(true);
    expect(buyStateSchema.safeParse("MAYBE").success).toBe(false);
  });

  it("defines the member roles", () => {
    expect(MEMBER_ROLES).toEqual(["owner", "member"]);
  });

  it("defines the note/attachment target types", () => {
    expect(TARGET_TYPES).toEqual([
      "TRIP",
      "STOP",
      "ITEM",
      "TRANSPORT",
      "ACCOMMODATION",
      "JOURNAL",
      "SNACK",
      "MARKER",
    ]);
  });

  it("validates and rejects via the Zod schemas", () => {
    expect(transportModeSchema.parse("TRAIN")).toBe("TRAIN");
    expect(transportModeSchema.safeParse("TELEPORT").success).toBe(false);

    expect(costOwnerTypeSchema.parse("ITEM")).toBe("ITEM");
    expect(costOwnerTypeSchema.safeParse("PERSON").success).toBe(false);

    expect(voteLevelSchema.parse("MUST")).toBe("MUST");
    expect(voteLevelSchema.safeParse("NOPE").success).toBe(false);

    expect(checklistKindSchema.parse("PACKING")).toBe("PACKING");
    expect(checklistKindSchema.safeParse("OTHER").success).toBe(false);

    expect(memberRoleSchema.parse("owner")).toBe("owner");
    expect(memberRoleSchema.safeParse("admin").success).toBe(false);

    expect(targetTypeSchema.parse("STOP")).toBe("STOP");
    expect(targetTypeSchema.safeParse("COST").success).toBe(false);
  });

  it("Feedback statuses include Needs review, first", () => {
    expect(FEEDBACK_STATUSES).toEqual(["NEEDS_REVIEW", "OPEN", "DONE", "WONTFIX"]);
  });

  // Spec 2026-10-17 R12: a per-account permission an Admin sets on the Admin page.
  it("defines the Review permissions, Off first (the default)", () => {
    expect(REVIEW_PERMISSIONS).toEqual(["OFF", "LIMITED", "UNLIMITED"]);
    expect(enumsModule.REVIEW_PERMISSIONS).toBe(enumValues.REVIEW_PERMISSIONS);
    expect(reviewPermissionSchema.parse("LIMITED")).toBe("LIMITED");
    expect(reviewPermissionSchema.safeParse("ADMIN").success).toBe(false);
    expect(reviewPermissionSchema.safeParse("off").success).toBe(false);
  });
});
