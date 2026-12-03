import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { formatISODate } from "../../lib/dates";
import { assertOutsideRepo } from "../layout-audit/config";
import { AUDIENCES } from "./audiences";
import { buildMatrix, MOMENT_IDS, type RunFile, type Shot } from "./matrix";

export interface FindingsFile {
  ranked: { rank: number; title: string; kind: "order" | "polish" | "structure"; shots: number[]; detail: string }[];
  byShot: Record<string, string[]>;
}

type RunShot = RunFile["shots"][number];

const MAX_SLICE_HEIGHT = 16000;
const QUALITY_START = 62;
const QUALITY_FLOOR = 44;
const TOTAL_LIMIT = 60_000_000;
const DESKTOP_DEVICES = ["1440", "768"];
const DEVICE_LABELS: Record<string, string> = {
  "iphone17-browser": "phone",
  "1440": "desktop",
  "iphone-se": "iPhone SE",
  "768": "768 wide",
};
const CELLS = [
  { trip: "real", device: "iphone17-browser", label: "Real · phone" },
  { trip: "photos", device: "iphone17-browser", label: "Photos · phone" },
  { trip: "real", device: "1440", label: "Real · desktop" },
  { trip: "photos", device: "1440", label: "Photos · desktop" },
] as const;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const cellIndex = (s: Shot) => (s.device === "1440" ? 2 : 0) + (s.trip === "photos" ? 1 : 0);

export function numberShots(shots: Shot[]): Map<string, number> {
  const main = shots
    .filter((s) => s.set === "main")
    .sort(
      (a, b) =>
        AUDIENCES.findIndex((x) => x.id === a.audience) - AUDIENCES.findIndex((x) => x.id === b.audience) ||
        MOMENT_IDS.indexOf(a.moment) - MOMENT_IDS.indexOf(b.moment) ||
        cellIndex(a) - cellIndex(b),
    );
  const ordered = [...main, ...shots.filter((s) => s.set === "extra"), ...shots.filter((s) => s.set === "journey")];
  return new Map(ordered.map((s, i) => [s.id, i + 1]));
}

const partNumber = (f: string) => Number(/-part(\d+)\.png$/.exec(f)?.[1] ?? 0);

export function sliceFiles(files: string[]): string[] {
  return files.filter((f) => !/-(?:fold|end)\.png$/.test(f)).sort((a, b) => partNumber(a) - partNumber(b));
}

const foldName = (id: string) => `${id}-fold.webp`;
const fullName = (id: string, part: number) => `${id}-full${part > 1 ? `-${part}` : ""}.webp`;
const resizeName = (label: string, shot: string) => `resize-${label}-${path.basename(shot, path.extname(shot))}.webp`;

const CSS = `
:root{color-scheme:light dark;--bg:#faf8f5;--fg:#1d1b19;--muted:#6b665f;--card:#fff;--line:#ddd7ce;--accent:#0b5cad;--warn:#8a4b00}
@media (prefers-color-scheme:dark){:root{--bg:#161412;--fg:#f0ece6;--muted:#a29b91;--card:#211e1b;--line:#38332e;--accent:#7db7f5;--warn:#f0b266}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
section{scroll-margin-top:72px}
main{max-width:1500px;margin:0 auto;padding:12px}
h1{font-size:1.6rem;margin:8px 0 0}
h2{font-size:1.35rem;margin:32px 0 4px;padding-top:8px;border-top:2px solid var(--line)}
h3{font-size:1.05rem;margin:20px 0 2px}
a{color:var(--accent)}
.muted{color:var(--muted);font-size:.9rem}
nav.index{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0;padding:8px 0;background:var(--bg)}
nav.index a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:22px;background:var(--card);text-decoration:none}
@media (min-width:900px){nav.index{position:sticky;top:0;z-index:2;border-bottom:1px solid var(--line)}}
ol.order{padding-left:1.4rem;margin:6px 0}
ul.ranked{list-style:none;padding:0;margin:8px 0;display:grid;gap:8px}
ul.ranked li{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}
.kind{display:inline-block;font-size:.75rem;text-transform:uppercase;letter-spacing:.04em;border:1px solid var(--line);border-radius:4px;padding:0 6px;margin-left:6px;color:var(--muted)}
.chips a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:2px 4px 2px 0;border:1px solid var(--line);border-radius:8px;text-decoration:none;font-weight:700}
.dials{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
.dials span{font-size:.8rem;padding:1px 8px;border-radius:10px;border:1px solid var(--line);color:var(--muted)}
.dials span.on{color:var(--fg);background:var(--card);border-color:var(--fg)}
.pill{display:inline-block;margin-top:2px;padding:1px 10px;border-radius:10px;background:var(--card);border:1px solid var(--line);font-size:.9rem}
.cells{list-style:none;padding:0;margin:8px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
@media (min-width:900px){.cells{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}}
.cell{min-width:0;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px;scroll-margin-top:72px}
.num{font-size:2rem;font-weight:800;line-height:1}
.cell .head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.cell .head span.lab{font-size:.85rem;color:var(--muted)}
.cell img{display:block;width:100%;height:auto;margin-top:6px;border:1px solid var(--line);background:#fff}
.cell a.full{display:inline-flex;align-items:center;min-height:44px;margin-right:12px}
.cell a.imglink{display:block;min-height:44px}
.gap{margin:8px 0;padding:24px 8px;text-align:center;border:1px dashed var(--line);border-radius:6px;color:var(--muted)}
.notice{color:var(--warn);font-size:.85rem}
.notes{margin:6px 0 0;padding-left:1.1rem;font-size:.9rem}
details{font-size:.85rem;margin-top:4px}
summary{cursor:pointer;min-height:32px;padding:4px 0}
details ul{margin:0;padding-left:1.1rem}
.tablewrap{overflow-x:auto;max-width:100%}
table{border-collapse:collapse;font-size:.85rem;width:100%}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
`;

function renderCell(s: Shot, n: number, label: string, run: RunShot | undefined, gapError: string | undefined, parts: number, notes: string[]): string {
  const dark = s.theme === "dark" ? `<div class="notice">dark requested: Share is light-only</div>` : "";
  const head = `<div class="head"><span class="num">${n}</span><span class="lab">${esc(label)}</span></div>${dark}`;
  if (!run) {
    const why = gapError ? `<div class="muted">${esc(gapError)}</div>` : "";
    return `<li class="cell" id="shot-${n}">${head}<div class="gap">not captured</div>${why}${notesHtml(notes)}</li>`;
  }
  const alt = `Shot ${n}: ${s.trip} ${s.audience} ${s.moment} ${s.device}`;
  const links = Array.from({ length: parts }, (_, i) => {
    const text = parts === 1 ? "Full page" : `Full page, part ${i + 1}`;
    return `<a class="full" href="${esc(`img/${fullName(s.id, i + 1)}`)}">${text}</a>`;
  }).join("");
  const found = run.findings.length
    ? `<details><summary>${run.findings.length} automatic finding${run.findings.length === 1 ? "" : "s"}</summary><ul>${run.findings
        .map((f) => `<li><b>${esc(f.check)}</b> ${f.text ? `“${esc(f.text)}” ` : ""}${esc(f.detail)}</li>`)
        .join("")}</ul></details>`
    : "";
  return (
    `<li class="cell" id="shot-${n}">${head}` +
    (parts
      ? `<a class="imglink" href="${esc(`img/${fullName(s.id, 1)}`)}"><img loading="lazy" src="${esc(`img/${foldName(s.id)}`)}" alt="${esc(alt)}"></a>`
      : `<img loading="lazy" src="${esc(`img/${foldName(s.id)}`)}" alt="${esc(alt)}">`) +
    `<div>${links}</div>${notesHtml(notes)}${found}</li>`
  );
}

function notesHtml(notes: string[]): string {
  return notes.length ? `<ul class="notes">${notes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
}

export function renderSheet(run: RunFile, findings: FindingsFile | null, fullParts: Map<string, number> = new Map()): string {
  const matrix = buildMatrix();
  const numbers = numberShots(matrix);
  const byId = new Map(run.shots.map((s) => [s.id, s]));
  const gapById = new Map(run.gaps.map((g) => [g.id, g.error]));
  const momentOf = (id: string) => run.moments.find((m) => m.id === id);
  const cellFor = (s: Shot, label: string) =>
    renderCell(s, numbers.get(s.id)!, label, byId.get(s.id), gapById.get(s.id), fullParts.get(s.id) ?? 1, findings?.byShot[String(numbers.get(s.id))] ?? []);

  const ranked = findings
    ? `<ul class="ranked">${[...findings.ranked]
        .sort((a, b) => a.rank - b.rank)
        .map(
          (r) =>
            `<li><b>${esc(String(r.rank))}. ${esc(r.title)}</b><span class="kind">${esc(r.kind)}</span><div>${esc(r.detail)}</div><div class="chips">${r.shots
              .map((n) => `<a href="#shot-${esc(String(n))}">${esc(String(n))}</a>`)
              .join("")}</div></li>`,
        )
        .join("")}</ul>`
    : `<p>Not reviewed yet</p>`;

  const audienceSections = AUDIENCES.map((a) => {
    const dials = Object.entries(a.dials)
      .map(([k, v]) => `<span class="${v ? "on" : ""}">${esc(k.replace(/^include|^show/, "").replace(/([A-Z])/g, " $1").trim().toLowerCase())}: ${v ? "on" : "off"}</span>`)
      .join("");
    const moments = MOMENT_IDS.map((mid) => {
      const m = momentOf(mid);
      const why = m?.why;
      const cells = CELLS.map((c) => {
        const shot = matrix.find(
          (s) => s.set === "main" && s.audience === a.id && s.moment === mid && s.trip === c.trip && s.device === c.device,
        )!;
        return cellFor(shot, c.label);
      }).join("");
      return (
        `<h3>${esc(m?.label ?? mid)}</h3>` +
        (why ? `<div class="muted">${esc(why)}</div>` : "") +
        (m?.pill ? `<div class="pill">${esc(m.pill)}</div>` : `<div class="muted">no pill recorded</div>`) +
        `<ul class="cells">${cells}</ul>`
      );
    }).join("");
    return `<section id="aud-${a.id}"><h2>${esc(a.label)}</h2><div class="dials">${dials}</div>${moments}</section>`;
  }).join("");

  const flat = (set: Shot["set"]) =>
    matrix
      .filter((s) => s.set === set)
      .map((s) => {
        const device = DEVICE_LABELS[s.device] ?? s.device;
        const label = `${momentOf(s.moment)?.label ?? s.moment} · ${s.trip} · ${device}${s.theme === "dark" ? " · dark" : ""}`;
        return cellFor(s, label);
      })
      .join("");

  const resizeRows = run.resize
    .flatMap((r) => {
      const rows = [
        ...r.findings.map((f) => ({ kind: "on the way down", f })),
        ...r.notRecovered.map((f) => ({ kind: "not recovered on the way up", f })),
      ].map(
        ({ kind, f }) =>
          `<tr><td>${esc(r.label)}</td><td>${esc(kind)}</td><td>${esc(f.check)}</td><td>${esc(f.range)}</td><td>${esc(f.text ?? f.selector)}</td><td>${esc(f.detail)}</td><td>${
            f.shot ? `<a href="${esc(`img/${resizeName(r.label, f.shot)}`)}">picture</a>` : ""
          }</td></tr>`,
      );
      if (r.error) rows.push(`<tr><td>${esc(r.label)}</td><td colspan="6">failed: ${esc(r.error)}</td></tr>`);
      if (!rows.length) rows.push(`<tr><td>${esc(r.label)}</td><td colspan="6">nothing broke between ${esc(String(r.steps[0]))} and ${esc(String(r.steps[r.steps.length - 1]))}px</td></tr>`);
      return rows;
    })
    .join("");
  const resize = run.resize.length
    ? `<div class="tablewrap"><table><thead><tr><th>Route</th><th>When</th><th>Check</th><th>Widths</th><th>Element</th><th>Detail</th><th></th></tr></thead><tbody>${resizeRows}</tbody></table></div>`
    : `<p class="muted">No resize results in this run.</p>`;

  const date = formatISODate(new Date());
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Share page design audit</title>
<style>${CSS}</style>
</head>
<body>
<main>
<h1>Share page design audit</h1>
<p class="muted">${date}. Quote a shot by its number.</p>
<nav class="index" aria-label="Sections">
<a href="#ranked">Ranked</a>${AUDIENCES.map((a) => `<a href="#aud-${a.id}">${esc(a.label)}</a>`).join("")}<a href="#extras">Extras</a><a href="#journey">Journey</a><a href="#resize">Resize</a>
</nav>
<section id="judging"><h2>Judged in this order</h2>
<p>A family member opens the link on a phone.</p>
<ol class="order">
<li>Where are they right now, and are they all right: place, local time there, weather, what they are doing today, without scrolling.</li>
<li>What have they been up to: the latest photos, newest first, one thumb movement away.</li>
<li>What happens next: the next Stop, the next Transport, and when.</li>
<li>The whole trip: map, Day by day, tally.</li>
</ol>
<p class="muted">Anything that pushes 1 and 2 below the first phone screen is a finding. Before the trip starts 2 does not exist and 3 takes its place.</p></section>
<section id="ranked"><h2>Ranked findings</h2>${ranked}</section>
${audienceSections}
<section id="extras"><h2>Extras</h2><p class="muted">Close family, photos Trip, on other screens. Dark shots render light: the Share page has no dark theme.</p><ul class="cells">${flat("extra")}</ul></section>
<section id="journey"><h2>Journey page</h2><ul class="cells">${flat("journey")}</ul></section>
<section id="resize"><h2>Resize results</h2>${resize}</section>
</main>
</body>
</html>
`;
}

interface Built {
  fullParts: Map<string, number>;
  total: number;
}

async function writeWebp(image: Sharp, file: string, quality: number): Promise<number> {
  const out = await image.webp({ quality }).toBuffer();
  await writeFile(file, out);
  return out.length;
}

async function buildImages(runDir: string, imgDir: string, run: RunFile, quality: number): Promise<Built> {
  const fullParts = new Map<string, number>();
  let total = 0;
  for (const s of run.shots) {
    const width = DESKTOP_DEVICES.includes(s.device) ? 1200 : 600;
    const scale = (file: string) => sharp(path.join(runDir, file)).resize({ width, withoutEnlargement: true });
    total += await writeWebp(scale(s.fold), path.join(imgDir, foldName(s.id)), quality);

    const parts = sliceFiles(s.files);
    const chunks: { buf: Buffer; width: number; height: number }[][] = [[]];
    let height = 0;
    for (const f of parts) {
      const { data, info } = await scale(f).toBuffer({ resolveWithObject: true });
      if (height > 0 && height + info.height > MAX_SLICE_HEIGHT) {
        chunks.push([]);
        height = 0;
      }
      chunks[chunks.length - 1].push({ buf: data, width: info.width, height: info.height });
      height += info.height;
    }
    for (const [i, chunk] of chunks.filter((c) => c.length).entries()) {
      let top = 0;
      const layers = chunk.map((p) => {
        const layer = { input: p.buf, top, left: 0 };
        top += p.height;
        return layer;
      });
      const canvas = sharp({ create: { width: chunk[0].width, height: top, channels: 3, background: "#ffffff" } }).composite(layers);
      total += await writeWebp(canvas, path.join(imgDir, fullName(s.id, i + 1)), quality);
    }
    fullParts.set(s.id, parts.length ? chunks.length : 0);
  }
  for (const r of run.resize) {
    for (const f of [...r.findings, ...r.notRecovered]) {
      if (!f.shot) continue;
      const input = sharp(path.join(runDir, f.shot)).resize({ width: 800, withoutEnlargement: true });
      total += await writeWebp(input, path.join(imgDir, resizeName(r.label, f.shot)), quality);
    }
  }
  return { fullParts, total };
}

async function main() {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const runArg = arg("--run");
  if (!runArg) throw new Error("Usage: sheet.ts --run <out> [--findings <file.json>]");
  const runDir = path.resolve(runArg);
  assertOutsideRepo(runDir, process.cwd());
  const run: RunFile = JSON.parse(await readFile(path.join(runDir, "run.json"), "utf8"));
  const findingsArg = arg("--findings");
  const findings: FindingsFile | null = findingsArg ? JSON.parse(await readFile(path.resolve(findingsArg), "utf8")) : null;

  const sheetDir = path.join(runDir, "sheet");
  const imgDir = path.join(sheetDir, "img");
  await rm(sheetDir, { recursive: true, force: true });
  await mkdir(imgDir, { recursive: true });

  let quality = QUALITY_START;
  let built = await buildImages(runDir, imgDir, run, quality);
  while (built.total > TOTAL_LIMIT && quality > QUALITY_FLOOR) {
    quality = Math.max(QUALITY_FLOOR, quality - 6);
    console.log(`images total ${(built.total / 1e6).toFixed(1)} MB, over ${TOTAL_LIMIT / 1e6} MB: redoing at WebP quality ${quality}`);
    built = await buildImages(runDir, imgDir, run, quality);
  }
  if (built.total > TOTAL_LIMIT) console.log(`still over the limit at the quality floor: images total ${(built.total / 1e6).toFixed(1)} MB, limit ${TOTAL_LIMIT / 1e6} MB`);
  await writeFile(path.join(sheetDir, "index.html"), renderSheet(run, findings, built.fullParts));

  const files = await readdir(imgDir);
  const sizes = await Promise.all(files.map(async (f) => ({ f, size: (await stat(path.join(imgDir, f))).size })));
  const html = (await stat(path.join(sheetDir, "index.html"))).size;
  const largest = sizes.reduce((a, b) => (b.size > a.size ? b : a));
  const sum = sizes.reduce((n, x) => n + x.size, html);
  console.log(`${sheetDir}: ${files.length + 1} files, ${(sum / 1e6).toFixed(1)} MB, quality ${quality}, largest ${largest.f} ${(largest.size / 1e6).toFixed(2)} MB`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
