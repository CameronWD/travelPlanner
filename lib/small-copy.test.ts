import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveMock, attachmentUpdateMock, scheduleBlobDeletionMock, reportErrorMock } = vi.hoisted(() => ({
  saveMock: vi.fn(),
  attachmentUpdateMock: vi.fn(),
  scheduleBlobDeletionMock: vi.fn(),
  reportErrorMock: vi.fn(),
}));

vi.mock("@/lib/storage", () => ({ getStorage: () => ({ save: saveMock }) }));
vi.mock("@/lib/db", () => ({ db: { attachment: { update: attachmentUpdateMock } } }));
vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: scheduleBlobDeletionMock }));
vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));

import { saveSmallCopy } from "./small-copy";

const opts = {
  attachmentId: "a1",
  storageKey: "trips/t1/photo.jpg",
  small: Buffer.from("webp"),
  route: "test#route",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("saveSmallCopy", () => {
  it("saves <key>-sm as webp and records smallKey", async () => {
    await saveSmallCopy(opts);

    expect(saveMock).toHaveBeenCalledWith("trips/t1/photo.jpg-sm", opts.small, "image/webp");
    expect(attachmentUpdateMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { smallKey: "trips/t1/photo.jpg-sm" },
    });
  });

  it("does not throw when storage fails: schedules the blob for deletion and leaves smallKey unset", async () => {
    saveMock.mockRejectedValue(new Error("disk full"));

    await expect(saveSmallCopy(opts)).resolves.toBeUndefined();

    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(["trips/t1/photo.jpg-sm"]);
    expect(reportErrorMock).toHaveBeenCalledWith(expect.any(Error), { route: "test#route", source: "server" });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });
});
