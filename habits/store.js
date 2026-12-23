// Everything stays on this device. Numbers and ticks: localStorage. Photos: IndexedDB.
// days["YYYY-MM-DD"] uses the same key format as the "Ernährung" app, and `fasting: true`
// is written for fasting days as that app does, so the file can be merged there later.
import { cleanGym, emptyGym } from "./gym.js";

const KEY = "habits.v1";
export const VERSION = 1;
export const empty = () => ({ version: VERSION, days: {}, reviews: {}, gym: emptyGym(), lastBackupAt: null });

const isKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k);
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const RULES = {
  weight: (v) => num(v, 30, 300), sleep: (v) => num(v, 0, 24), steps: (v) => num(v, 0, 100000),
  protein: (v) => [0, 1, 2].includes(v), move: (v) => [0, 1, 2].includes(v),
  bed: (v) => typeof v === "boolean", ladder: (v) => typeof v === "boolean", fasting: (v) => typeof v === "boolean",
  type: (v) => ["normal", "fast", "family", "exam"].includes(v),
};
export function clean(raw) {
  if (!raw || typeof raw !== "object" || raw.version !== VERSION || !raw.days || typeof raw.days !== "object") return null;
  const s = empty();
  for (const [k, d] of Object.entries(raw.days)) {
    if (!isKey(k) || !d || typeof d !== "object") continue;
    const o = {};
    for (const f in RULES) if (d[f] !== undefined && RULES[f](d[f])) o[f] = d[f];
    s.days[k] = o;
  }
  for (const [k, r] of Object.entries(raw.reviews || {})) {
    if (isKey(k) && r && typeof r === "object") s.reviews[k] = { worked: String(r.worked || "").slice(0, 500), change: String(r.change || "").slice(0, 500) };
  }
  s.gym = cleanGym(raw.gym);
  if (typeof raw.lastBackupAt === "string") s.lastBackupAt = raw.lastBackupAt;
  return s;
}
export function load() {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { return { state: empty(), error: "This browser blocks storage. Entries will not be kept." }; }
  if (!text) return { state: empty() };
  try { const s = clean(JSON.parse(text)); if (s) return { state: s }; } catch { /* handled below */ }
  try { localStorage.setItem(`${KEY}.damaged.${Date.now()}`, text); } catch { /* full */ }
  return { state: empty(), error: "Saved data was damaged. It was set aside, please import your last backup." };
}
export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

let dbp;
function db() {
  dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open("habits-photos", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" }).createIndex("date", "date");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  });
  return dbp;
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const tx = d.transaction("photos", mode);
    const q = fn(tx.objectStore("photos"));
    tx.oncomplete = () => ok(q && q.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
// A photo is { id, date, at, data: ArrayBuffer (JPEG), meal?, kcal? }. ArrayBuffers are the safest type on iOS.
export const photos = {
  add: (p) => run("readwrite", (s) => s.put(p)),
  remove: (id) => run("readwrite", (s) => s.delete(id)),
  clear: () => run("readwrite", (s) => s.clear()),
  onDay: (date) => run("readonly", (s) => s.index("date").getAll(date)),
  between: (a, b) => run("readonly", (s) => s.index("date").getAll(IDBKeyRange.bound(a, b))),
  all: () => run("readonly", (s) => s.getAll()),
};
export async function shrink(file, max = 1000) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("not an image")); img.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.72));
    if (!blob) throw new Error("could not convert");
    return await blob.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}
export const b64 = {
  to(buf) { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); },
  from(str) { return Uint8Array.from(atob(str), (c) => c.charCodeAt(0)).buffer; },
};
