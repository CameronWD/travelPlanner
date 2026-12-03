import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const SHAPES = [
  [1600, 1200],
  [1200, 1600],
  [1400, 1400],
  [1920, 1080],
  [1080, 1920],
] as const;
const COUNT = 40;
const OUT = path.join(process.cwd(), "audit", "photos", "stock");

async function exists(file: string): Promise<boolean> {
  return stat(file).then(() => true, () => false);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  for (let n = 1; n <= COUNT; n++) {
    const file = path.join(OUT, `photo-${String(n).padStart(2, "0")}.jpg`);
    if (await exists(file)) continue;
    const [w, h] = SHAPES[(n - 1) % SHAPES.length];
    const res = await fetch(`https://picsum.photos/seed/teepee-${n}/${w}/${h}.jpg`);
    if (!res.ok) throw new Error(`photo ${n}: HTTP ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    console.log(`photo-${String(n).padStart(2, "0")}.jpg ${w}x${h}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
