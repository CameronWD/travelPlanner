import { afterEach, beforeEach } from "vitest";

export function stubPendingImages() {
  const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete")!;
  beforeEach(() => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => false });
  });
  afterEach(() => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", original);
  });
}
