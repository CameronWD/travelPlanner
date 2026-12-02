import { describe, it, expect } from "vitest";
import { attachmentBlobKeys } from "./attachment-blob-keys";

describe("attachmentBlobKeys", () => {
  it("names the photo and its small copy", () => {
    expect(attachmentBlobKeys({ storageKey: "a", smallKey: "a-sm" })).toEqual(["a", "a-sm"]);
  });

  it("drops the keys an Attachment doesn't have", () => {
    expect(attachmentBlobKeys({ storageKey: "a", smallKey: null })).toEqual(["a"]);
    expect(attachmentBlobKeys({ storageKey: null, smallKey: null })).toEqual([]);
  });
});
