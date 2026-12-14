import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { OutboxPhoto } from "@/lib/outbox/types";

vi.mock("./ready-photo", () => ({ readyPhoto: vi.fn() }));

import { readyPhoto } from "./ready-photo";
import { usePickedPhoto } from "./use-picked-photo";

type Result = OutboxPhoto | string;

function deferred() {
  let resolve!: (r: Result) => void;
  const promise = new Promise<Result>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function photo(id: string, withSmall = true): OutboxPhoto {
  return {
    id,
    file: new Blob(["f"], { type: "image/webp" }),
    small: withSmall ? new Blob(["s"], { type: "image/webp" }) : null,
    name: `${id}.webp`,
    type: "image/webp",
  };
}

const file = (name = "a.jpg") => new File(["x"], name, { type: "image/jpeg" });
const INITIAL = { photo: null, previewUrl: null, preparing: false, error: null };

let n = 0;
beforeEach(() => {
  vi.mocked(readyPhoto).mockReset();
  n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});

const snapshot = (r: { current: ReturnType<typeof usePickedPhoto> }) => ({
  photo: r.current.photo,
  previewUrl: r.current.previewUrl,
  preparing: r.current.preparing,
  error: r.current.error,
});

describe("usePickedPhoto", () => {
  it("starts empty", () => {
    const { result } = renderHook(() => usePickedPhoto());
    expect(snapshot(result)).toEqual(INITIAL);
  });

  it("is preparing while the check runs, then holds the photo and a preview of its small copy", async () => {
    const d = deferred();
    vi.mocked(readyPhoto).mockReturnValue(d.promise);
    const { result } = renderHook(() => usePickedPhoto());
    act(() => result.current.pick(file()));
    expect(result.current.preparing).toBe(true);
    const p = photo("p1");
    await act(async () => d.resolve(p));
    expect(result.current.photo).toBe(p);
    expect(result.current.previewUrl).toBe("blob:1");
    expect(result.current.preparing).toBe(false);
    expect(vi.mocked(URL.createObjectURL).mock.calls[0][0]).toBe(p.small);
  });

  it("previews the photo itself when there is no small copy", async () => {
    const p = photo("p1", false);
    vi.mocked(readyPhoto).mockResolvedValue(p);
    const { result } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    expect(vi.mocked(URL.createObjectURL).mock.calls[0][0]).toBe(p.file);
  });

  it("clears the error when a new pick starts", async () => {
    vi.mocked(readyPhoto).mockResolvedValueOnce("nope");
    const { result } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    expect(result.current.error).toBe("nope");
    vi.mocked(readyPhoto).mockReturnValueOnce(deferred().promise);
    act(() => result.current.pick(file()));
    expect(result.current.error).toBeNull();
  });

  it("keeps a prepared photo and its preview when a later pick is refused", async () => {
    const p = photo("p1");
    vi.mocked(readyPhoto).mockResolvedValueOnce(p).mockResolvedValueOnce("too big");
    const { result } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    await act(async () => result.current.pick(file("b.jpg")));
    expect(result.current.error).toBe("too big");
    expect(result.current.preparing).toBe(false);
    expect(result.current.photo).toBe(p);
    expect(result.current.previewUrl).toBe("blob:1");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("ignores a first check that resolves late with a photo", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(readyPhoto).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => usePickedPhoto());
    act(() => result.current.pick(file()));
    act(() => result.current.pick(file("b.jpg")));
    const p2 = photo("p2");
    await act(async () => second.resolve(p2));
    await act(async () => first.resolve(photo("p1")));
    expect(result.current.photo).toBe(p2);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("ignores a first check that resolves late with a refusal", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(readyPhoto).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => usePickedPhoto());
    act(() => result.current.pick(file()));
    act(() => result.current.pick(file("b.jpg")));
    await act(async () => first.resolve("late refusal"));
    expect(result.current.error).toBeNull();
    expect(result.current.preparing).toBe(true);
    await act(async () => second.resolve(photo("p2")));
    expect(result.current.error).toBeNull();
    expect(result.current.photo?.id).toBe("p2");
  });

  it("clear during a check leaves the initial state once the check resolves", async () => {
    const d = deferred();
    vi.mocked(readyPhoto).mockReturnValue(d.promise);
    const { result } = renderHook(() => usePickedPhoto());
    act(() => result.current.pick(file()));
    act(() => result.current.clear());
    await act(async () => d.resolve(photo("p1")));
    expect(snapshot(result)).toEqual(INITIAL);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("clear after success resets and revokes the preview", async () => {
    vi.mocked(readyPhoto).mockResolvedValue(photo("p1"));
    const { result } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    act(() => result.current.clear());
    expect(snapshot(result)).toEqual(INITIAL);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  });

  it("revokes the old preview when the photo is replaced", async () => {
    vi.mocked(readyPhoto).mockResolvedValueOnce(photo("p1")).mockResolvedValueOnce(photo("p2"));
    const { result } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    await act(async () => result.current.pick(file("b.jpg")));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
    expect(result.current.previewUrl).toBe("blob:2");
  });

  it("revokes the current preview on unmount", async () => {
    vi.mocked(readyPhoto).mockResolvedValue(photo("p1"));
    const { result, unmount } = renderHook(() => usePickedPhoto());
    await act(async () => result.current.pick(file()));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  });

  it("sets nothing when a check resolves after unmount", async () => {
    const d = deferred();
    vi.mocked(readyPhoto).mockReturnValue(d.promise);
    const { result, unmount } = renderHook(() => usePickedPhoto());
    act(() => result.current.pick(file()));
    unmount();
    await act(async () => d.resolve(photo("p1")));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
