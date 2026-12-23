// Gemeinsamer Zustand: Ernährung (ernaehrung.v1), Gewohnheiten und Gym (habits.v1), ausgewählter Tag.
// Zwei Schlüssel, damit die Daten beider früheren Apps ohne Umzug weiterlaufen.
import * as L from "./logic.js";
import * as food from "./store.js";
import * as habit from "./habitstore.js";

const a = food.load(), b = habit.load();
const today = L.logicalToday();
export const db = { n: a.state, h: b.state, today, day: today, problems: [a.error, b.error].filter(Boolean) };

export const saveFood = () => food.save(db.n);
export const saveHabits = () => habit.save(db.h);

// Fastentage stehen nur noch im Tagestyp. Alte Markierungen der Ernährungs-App werden übernommen.
export function linkApps() {
  let changed = food.addMenu(db.n);
  for (const [k, d] of Object.entries(db.n.days)) {
    if (d && d.fasting && /^\d{4}-\d{2}-\d{2}$/.test(k)) {
      const day = (db.h.days[k] ||= {});
      if (!day.type) { day.type = "fast"; day.fasting = true; }
      changed = true;
    }
  }
  L.setStart(db.n.menuStart);
  if (changed && saveHabits()) { db.n.days = {}; saveFood(); }
}
linkApps();

export const isFast = (k) => L.dayType(k, db.h.days[k]) === "fast";
export function setType(k, type) {
  const d = (db.h.days[k] ||= {});
  d.type = type;
  if (type === "fast") d.fasting = true; else delete d.fasting;
  if (!saveHabits()) toast("Nicht gespeichert: Der Speicher ist voll.");
}
export function setFast(k, on) {
  const std = L.defaultType(k);
  setType(k, on ? "fast" : std === "fast" ? "normal" : std);
}

// Eingetragene Mahlzeiten zählen für die Protein-Gewohnheit: ab 100 g klein, ab 165 g voll.
export const proteinOn = (k) => Math.round(db.n.entries.reduce((s, e) => (e.date === k ? s + (e.protein || 0) : s), 0));
export function days() {
  const out = { ...db.h.days }, sums = {};
  for (const e of db.n.entries) sums[e.date] = (sums[e.date] || 0) + (e.protein || 0);
  for (const [k, g] of Object.entries(sums)) {
    const p = g >= 165 ? 2 : g >= 100 ? 1 : 0;
    if (p > ((out[k] || {}).protein || 0)) out[k] = { ...out[k], protein: p };
  }
  return out;
}

// Vier Wochenmenüs im Wechsel ab dem Alltagsstart, freitags zusätzlich der Thunfischteller. Davor nur die drei schnellsten.
const SETS = [["M01", "M04", "M09"], ["M02", "M05", "M13"], ["M03", "M06", "M11"], ["M01", "M07", "M12"]];
export function weekMenu(k) {
  const start = db.n.menuStart;
  if (!start || k < start) return ["M01", "M09", "M14"];
  const n = Math.round((L.toDate(L.mondayOf(k)) - L.toDate(start)) / 604800000);
  return [...SETS[n % 4], "M14"];
}
export function startRoutine() {
  db.n.menuStart = L.mondayOf(db.today);
  L.setStart(db.n.menuStart);
  return saveFood();
}

// Letzter brauchbarer Wochenschnitt, sonst der letzte Messwert der vergangenen 14 Tage.
export function currentWeight() {
  for (const m of [L.mondayOf(db.today), L.addDays(L.mondayOf(db.today), -7)]) {
    const s = L.weekStats(db.h.days, m);
    if (s.weighIns >= 4) return { kg: s.weight };
  }
  for (let i = 0; i < 14; i++) {
    const w = (db.h.days[L.addDays(db.today, -i)] || {}).weight;
    if (w) return { kg: w };
  }
  return null;
}

let timer;
export function toast(text, label, action) {
  const el = document.querySelector("#toast");
  el.replaceChildren(text);
  if (label) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.textContent = label;
    btn.onclick = () => { el.hidden = true; action(); };
    el.append(btn);
  }
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (el.hidden = true), label ? 5000 : 3500);
}

// h("div.card", { onclick }, …) baut Elemente. Text wird immer als Text gesetzt, nie als HTML.
export function h(tag, props = {}, ...kids) {
  const [head, ...cls] = tag.split(".");
  const [t, id] = head.split("#");
  const e = document.createElement(t);
  if (id) e.id = id;
  if (cls.length) e.className = cls.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
export const fmtDate = (k, o) => L.toDate(k).toLocaleDateString("de-DE", o);
export const de = (n, d = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
export const inField = (v) => (v === undefined || v === null ? "" : String(v).replace(".", ","));
