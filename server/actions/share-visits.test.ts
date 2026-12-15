import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ requireAdmin: vi.fn(), readShareVisitsReport: vi.fn() }));

vi.mock("@/lib/guards", () => ({ requireAdmin: m.requireAdmin }));
vi.mock("@/lib/share-visits/report", () => ({ readShareVisitsReport: m.readShareVisitsReport }));

import { listShareVisits } from "./share-visits";

beforeEach(() => {
  vi.clearAllMocks();
  m.requireAdmin.mockResolvedValue({ id: "admin-1" });
  m.readShareVisitsReport.mockResolvedValue({ links: [], before: null });
});

describe("listShareVisits", () => {
  it("refuses a non-Admin and reads nothing", async () => {
    m.requireAdmin.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(listShareVisits("UTC")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(m.readShareVisitsReport).not.toHaveBeenCalled();
  });

  it("gives an Admin the report for their time zone", async () => {
    await expect(listShareVisits("Australia/Brisbane")).resolves.toEqual({ links: [], before: null });
    expect(m.readShareVisitsReport).toHaveBeenCalledWith("Australia/Brisbane");
  });
});
