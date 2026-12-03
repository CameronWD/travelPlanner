import { describe, expect, it } from "vitest";
import { assertLocalStorage, mimeOf } from "./journal-store";

describe("assertLocalStorage", () => {
  it("passes when the driver is unset or local", () => {
    expect(() => assertLocalStorage({})).not.toThrow();
    expect(() => assertLocalStorage({ STORAGE_DRIVER: "local" })).not.toThrow();
  });

  it("throws for r2 and s3", () => {
    expect(() => assertLocalStorage({ STORAGE_DRIVER: "r2" })).toThrow(/not local/);
    expect(() => assertLocalStorage({ STORAGE_DRIVER: "s3" })).toThrow(/not local/);
  });
});

describe("mimeOf", () => {
  it("maps known extensions case-insensitively", () => {
    expect(mimeOf("/x/a.JPG")).toBe("image/jpeg");
    expect(mimeOf("b.webp")).toBe("image/webp");
  });
  it("names the file for an unknown extension", () => {
    expect(() => mimeOf("/x/journal-2.heic")).toThrow(/journal-2\.heic/);
  });
});
