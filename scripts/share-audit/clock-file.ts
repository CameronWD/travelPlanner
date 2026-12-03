import { rm, writeFile } from "node:fs/promises";

export async function writeClock(
  file: string,
  fakeNow: Date,
  realNow: Date = new Date(),
): Promise<void> {
  await writeFile(file, String(fakeNow.getTime() - realNow.getTime()));
}

export async function clearClock(file: string): Promise<void> {
  await rm(file, { force: true });
}
