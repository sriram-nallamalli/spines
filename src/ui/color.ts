/** Spine colours: from the `spine` property, else sampled from the cover, else a calm palette. */
import type { Book } from "../core/book";
import { hash } from "../core/shelf";
import { getDoc } from "./dom";

interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
let store: KeyValue | undefined;
/** The host decides where the colour cache lives (localStorage on the web, the vault's storage in Obsidian). */
export function setColorStorage(kv: KeyValue | undefined) {
  if (kv && kv !== store) {
    store = kv;
    cache.clear();
  }
}

export const PALETTE = ["#1f4d3a", "#8a2f3c", "#2b4166", "#9a6a22", "#4b3a2a", "#55663a", "#7d4a3a", "#2f5560", "#5e3a5a", "#a0522d", "#3d5a40", "#6a2c2c"];

export interface SpineColor {
  bg: string;
  band: string;
  ink: string;
}

const cache = new Map<string, SpineColor | null>();
const pending = new Map<string, Promise<SpineColor | null>>();
const LS = "spines:colors:v1";

function loadCache() {
  if (cache.size) return;
  try {
    const raw = JSON.parse(store?.get(LS) || "{}") as Record<string, SpineColor>;
    for (const [k, v] of Object.entries(raw)) cache.set(k, v);
  } catch {
    /* storage unavailable */
  }
}

function saveCache() {
  try {
    const o: Record<string, SpineColor> = {};
    let n = 0;
    for (const [k, v] of cache) if (v && n++ < 2000) o[k] = v;
    store?.set(LS, JSON.stringify(o));
  } catch {
    /* storage unavailable */
  }
}

function lum([r, g, b]: number[]): number {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

const hex = (c: number[]) => "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");

export function inkFor(bg: string): string {
  const m = bg.replace("#", "");
  const full = m.length === 3 ? m.split("").map((x) => x + x).join("") : m.slice(0, 6);
  const c = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return lum(c) > 0.36 ? "#1f1a14" : "#f7efe1";
}

export function fallbackColor(b: Book): SpineColor {
  const bg = b.spine || PALETTE[hash(b.title + b.author) % PALETTE.length];
  return { bg, band: "rgba(246,236,217,.35)", ink: inkFor(bg) };
}

/** Dominant colour + a contrasting accent, from a small downsample of the cover. */
function sample(img: HTMLImageElement): SpineColor | null {
  const c = getDoc().createElement("canvas");
  c.width = 24;
  c.height = 36;
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return null;
  // Sample the top 70% of the cover: that's the art. Series bands and barcodes sit at the bottom.
  x.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.7, 0, 0, 24, 36);
  let data: Uint8ClampedArray;
  try {
    data = x.getImageData(0, 0, 24, 36).data;
  } catch {
    return null; // tainted canvas (no CORS)
  }
  const buckets = new Map<string, { n: number; sum: number[] }>();
  for (let i = 0; i < data.length; i += 4) {
    const px = [data[i], data[i + 1], data[i + 2]];
    const k = px.map((v) => v >> 5).join(",");
    const bk = buckets.get(k) || { n: 0, sum: [0, 0, 0] };
    bk.n++;
    px.forEach((v, j) => (bk.sum[j] += v));
    buckets.set(k, bk);
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
  const ranked = sorted.map((b) => b.sum.map((s) => s / b.n));
  const sat = (c: number[]) => (Math.max(...c) - Math.min(...c)) / 255;
  let main = ranked[0];
  if (!main) return null;
  // A cover that's mostly black or white usually still has a colour that defines it.
  const flat = lum(main) < 0.03 || lum(main) > 0.85;
  if (flat) {
    const alt = ranked.findIndex((c, i) => i > 0 && sat(c) > 0.25 && sorted[i].n >= sorted[0].n * 0.35);
    if (alt > 0) main = ranked[alt];
  }
  const far = ranked.slice(1, 8).filter((c) => c.reduce((s, v, i) => s + Math.abs(v - main[i]), 0) > 90);
  const band = far.sort((a, b) => sat(b) - sat(a))[0] || main;
  const bg = hex(main);
  return { bg, band: hex(band), ink: inkFor(bg) };
}

/** Resolve (and cache) a cover's colours. Returns null if the image can't be read. */
export function coverColor(src: string): Promise<SpineColor | null> {
  loadCache();
  if (cache.has(src)) return Promise.resolve(cache.get(src) ?? null);
  const p0 = pending.get(src);
  if (p0) return p0;
  const p = new Promise<SpineColor | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      const c = img.naturalWidth > 2 ? sample(img) : null;
      cache.set(src, c);
      saveCache();
      resolve(c);
    };
    img.onerror = () => {
      cache.set(src, null);
      resolve(null);
    };
    img.src = src;
  }).finally(() => pending.delete(src));
  pending.set(src, p);
  return p;
}

export function cachedColor(src: string | null | undefined): SpineColor | null {
  if (!src) return null;
  loadCache();
  return cache.get(src) ?? null;
}
