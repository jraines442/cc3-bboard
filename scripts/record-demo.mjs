#!/usr/bin/env node
/**
 * Records the README demo GIF by driving a real browser through the app.
 *
 *   npm run dev            # in another terminal
 *   npm run demo:gif       # writes docs/demo.gif
 *   npm run demo:gif -- --shots   # also saves PNG stills to docs/screens/
 *
 * Uses an installed Chromium-family browser (Edge by default, no download).
 * Env: DEMO_URL (default http://localhost:$WEB_PORT), DEMO_BROWSER_CHANNEL
 * (msedge | chrome), DEMO_THEME (dark | light).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import gifenc from "gifenc";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";

const { GIFEncoder, applyPalette, quantize } = gifenc;

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL =
  process.env.DEMO_URL ?? `http://localhost:${process.env.WEB_PORT ?? 5173}`;
const CHANNEL = process.env.DEMO_BROWSER_CHANNEL ?? "msedge";
const THEME = process.env.DEMO_THEME ?? "dark";
const VIEWPORT = { width: 1280, height: 800 };
const OUT_WIDTH = 960; // downscale for README weight
const FRAME_MS = 110;
const SHOTS = process.argv.includes("--shots");

const browser = await chromium.launch({ channel: CHANNEL });
const page = await browser.newPage({
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
});
await page.addInitScript(
  (theme) => localStorage.setItem("bidboard:theme", theme),
  THEME,
);

/* ---------- frame capture ---------- */

const frames = [];
let recording = false;
let last = Date.now();

async function grab() {
  const png = PNG.sync.read(await page.screenshot({ type: "png" }));
  const now = Date.now();
  if (frames.length) frames[frames.length - 1].delay = Math.max(40, now - last);
  last = now;
  frames.push({ ...downscale(png, OUT_WIDTH), delay: FRAME_MS });
}

async function film(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await grab();
    await page.waitForTimeout(Math.max(0, FRAME_MS - 60));
  }
}

/** Run an action while capturing frames in parallel. */
async function act(action, settleMs = 600) {
  recording = true;
  const loop = (async () => {
    while (recording) await grab();
  })();
  await action();
  await page.waitForTimeout(settleMs);
  recording = false;
  await loop;
}

async function typeSlowly(selector, text) {
  for (const ch of text) {
    await page.type(selector, ch);
    await grab();
  }
}

async function still(name) {
  if (!SHOTS) return;
  await mkdir(resolve(root, "docs/screens"), { recursive: true });
  await page.screenshot({ path: resolve(root, `docs/screens/${name}.png`) });
}

/* ---------- the tour ---------- */

await page.goto(`${BASE_URL}/#/`, { waitUntil: "networkidle" });
await film(1600); // hero count-up + ticker
await still("01-hero");

await act(() => page.mouse.wheel(0, 560), 700);
await film(500);
await still("02-board");

await page.click(".search input");
await typeSlowly(".search input", "fiber");
await film(900);
await still("03-search");

await act(async () => {
  await page.fill(".search input", "");
}, 500);
await act(
  () => page.getByRole("button", { name: /^Public Works/ }).click(),
  700,
);
await act(
  () => page.getByRole("button", { name: /^Public Works/ }).click(),
  500,
);

await act(() => page.getByRole("radio", { name: "Largest" }).click(), 700);
await act(() => page.getByRole("radio", { name: "Closing soon" }).click(), 700);

await act(() => page.locator(".card__title a").first().click(), 1200);
await film(1400); // live countdown ticking
await still("04-detail");
await act(() => page.mouse.wheel(0, 520), 800);
await film(600);
await act(
  () => page.getByRole("button", { name: /Follow this bid/ }).click(),
  1200,
);

await act(() => page.keyboard.press("Control+K"), 500);
await typeSlowly(".palette__input input", "award");
await film(500);
await still("05-palette");
await act(() => page.keyboard.press("Enter"), 1200);
await act(() => page.locator(".card__title a").first().click(), 1000);
await act(() => page.mouse.wheel(0, 700), 900);
await film(700);
await still("06-tabulation");

await act(() => page.getByRole("link", { name: "Buyer" }).click(), 1200);
await film(900);
await still("07-buyer");
await act(() => page.mouse.wheel(0, 450), 800);
await film(700);

await act(() => page.getByRole("link", { name: "Vendor" }).click(), 1200);
await film(800);
await still("08-vendor");
await act(async () => {
  await page.setInputFiles(".drop input[type=file]", {
    name: "Bluewater_Proposal_HP-PW-2026-041.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 demo proposal " + "x".repeat(48_000)),
  });
}, 1600);
await film(1400);
await still("09-sealed");

await browser.close();

/* ---------- encode ---------- */

function downscale({ width, height, data }, outWidth) {
  const scale = width / outWidth;
  const outHeight = Math.round(height / scale);
  const out = new Uint8Array(outWidth * outHeight * 4);
  // Box filter: average the source pixels behind each output pixel.
  for (let y = 0; y < outHeight; y++) {
    const sy0 = Math.floor(y * scale);
    const sy1 = Math.min(height, Math.floor((y + 1) * scale));
    for (let x = 0; x < outWidth; x++) {
      const sx0 = Math.floor(x * scale);
      const sx1 = Math.min(width, Math.floor((x + 1) * scale));
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * width + sx) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      const o = (y * outWidth + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return { width: outWidth, height: outHeight, data: out };
}

// 1. Collapse identical consecutive frames into longer delays.
const unique = [];
for (const frame of frames) {
  const prev = unique[unique.length - 1];
  if (
    prev &&
    Buffer.compare(Buffer.from(prev.data), Buffer.from(frame.data)) === 0
  ) {
    prev.delay += frame.delay;
  } else {
    unique.push({ ...frame });
  }
}

// 2. One global 255-colour palette sampled across the whole tour; slot 255 is transparent.
const { width, height } = unique[0];
const pixelCount = width * height;
const sampled = [];
for (let f = 0; f < unique.length; f += 3) {
  const { data } = unique[f];
  for (let p = f % 5; p < pixelCount; p += 5)
    sampled.push(data[p * 4], data[p * 4 + 1], data[p * 4 + 2], 255);
}
const palette = quantize(new Uint8Array(sampled), 255);
const TRANSPARENT = palette.length;
palette.push([0, 0, 0]);
while (palette.length < 256) palette.push([0, 0, 0]);

// 3. Encode only pixels that changed since the previous frame; the rest are transparent.
const gif = GIFEncoder();
let prevIndex = null;
for (const [i, frame] of unique.entries()) {
  const index = applyPalette(frame.data, palette.slice(0, TRANSPARENT));
  let out = index;
  if (prevIndex) {
    out = new Uint8Array(pixelCount);
    for (let p = 0; p < pixelCount; p++)
      out[p] = index[p] === prevIndex[p] ? TRANSPARENT : index[p];
  }
  gif.writeFrame(out, width, height, {
    palette: i === 0 ? palette : undefined,
    delay: Math.min(frame.delay, 2500),
    transparent: i > 0,
    transparentIndex: TRANSPARENT,
    dispose: 1,
  });
  prevIndex = index;
}
gif.finish();
frames.encoded = unique;

const outPath = resolve(root, "docs/demo.gif");
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, gif.bytes());
console.info(
  `Wrote ${outPath} — ${frames.encoded.length} frames, ${(gif.bytes().length / 1024 / 1024).toFixed(1)} MB`,
);
