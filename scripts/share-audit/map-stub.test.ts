import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { isMapPictureRequest, mapPictureSize, mapStubPng } from "./map-stub";

describe("isMapPictureRequest", () => {
  it("matches a Static Maps picture request, with or without a query", () => {
    expect(isMapPictureRequest("https://maps.googleapis.com/maps/api/staticmap?center=1,2&size=640x256&scale=2&key=k")).toBe(true);
    expect(isMapPictureRequest("https://maps.googleapis.com/maps/api/staticmap")).toBe(true);
  });

  it("does not match the Maps JavaScript API loader, a tile or an unrelated URL", () => {
    expect(isMapPictureRequest("https://maps.googleapis.com/maps/api/js?key=k&libraries=places")).toBe(false);
    expect(isMapPictureRequest("https://maps.googleapis.com/maps/vt?pb=!1m5&x=1&y=2&z=3")).toBe(false);
    expect(isMapPictureRequest("https://maps.googleapis.com/maps/api/staticmapx?size=1x1")).toBe(false);
    expect(isMapPictureRequest("http://localhost:3000/share/abc")).toBe(false);
  });
});

describe("mapPictureSize", () => {
  it("multiplies size by scale and defaults scale to 1", () => {
    expect(mapPictureSize("https://maps.googleapis.com/maps/api/staticmap?size=640x256&scale=2")).toEqual({ width: 1280, height: 512 });
    expect(mapPictureSize("https://maps.googleapis.com/maps/api/staticmap?size=320x200")).toEqual({ width: 320, height: 200 });
  });
});

describe("mapStubPng", () => {
  it("returns a PNG of the requested size", async () => {
    const png = await mapStubPng(640, 256);
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect([meta.width, meta.height]).toEqual([640, 256]);
  });
});
