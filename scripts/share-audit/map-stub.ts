import sharp from "sharp";

const STATIC_MAP = /^https:\/\/maps\.googleapis\.com\/maps\/api\/staticmap(?:[?#]|$)/;
const MAP_COLOUR = "#e5e3df";

export function isMapPictureRequest(url: string): boolean {
  return STATIC_MAP.test(url);
}

export function mapPictureSize(url: string): { width: number; height: number } {
  const params = new URL(url).searchParams;
  const [w, h] = (params.get("size") ?? "640x256").split("x").map(Number);
  const scale = Number(params.get("scale") ?? 1) || 1;
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

export async function mapStubPng(width: number, height: number): Promise<Buffer> {
  const fontSize = Math.max(10, Math.round(Math.min(width, height) / 16));
  const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="${fontSize}" y="${height - fontSize}" font-family="sans-serif" font-size="${fontSize}" fill="#8a8a8a">map</text></svg>`;
  return sharp({ create: { width, height, channels: 3, background: MAP_COLOUR } })
    .composite([{ input: Buffer.from(label) }])
    .png()
    .toBuffer();
}
