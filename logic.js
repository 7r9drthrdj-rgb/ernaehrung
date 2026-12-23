// Reine Logik: Datum, Tagestyp, Stufe des Tages, Wochenwerte. Kein DOM, kein Speicher.
export const STEP_TARGET = 7000;

export function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function toDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12); // 12 Uhr: robust gegen Zeitumstellung
}
export function addDays(key, n) {
  const d = toDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
// Zwischen 0:00 und 3:59 Uhr läuft noch der Vortag.
export function logicalToday(now = new Date()) {
  const key = dateKey(now);
  return now.getHours() < 4 ? addDays(key, -1) : key;
}
export function mondayOf(key) {
  return addDays(key, -((toDate(key).getDay() + 6) % 7));
}
export function weekKeys(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
// Erster Montag im normalen Alltag. Bis dahin sind Ferien: Nicht-Fastentage zählen als Familientage.
let start = null;
export const setStart = (monday) => { start = monday || null; };
// Vorgabe: Mo/Do Fasten, Sa/So Familie. Pro Tag änderbar.
export function defaultType(key) {
  const wd = toDate(key).getDay();
  if (wd === 1 || wd === 4) return "fast";
  if (wd === 0 || wd === 6 || !start || key < start) return "family";
  return "normal";
}
export function dayType(key, day) {
  return (day && day.type) || defaultType(key);
}

const has = (x) => typeof x === "number" && Number.isFinite(x);

// Jede Gewohnheit zählt 0 (nein), 1 (klein) oder 2 (voll).
export function scores(key, day = {}) {
  const type = dayType(key, day);
  const protein = day.protein || 0;
  let move = day.move || 0;
  if (has(day.steps) && day.steps >= STEP_TARGET) move = Math.max(move, type === "family" ? 2 : 1);
  // An Fastentagen und in Prüfungswochen sind zehn Minuten schon das volle Maß.
  if (move === 1 && (type === "fast" || type === "exam")) move = 2;
  if (move === 1 && type === "family" && day.ladder) move = 2;
  return { protein, move, bed: day.bed ? 2 : 0 };
}
export function level(key, day) {
  const s = scores(key, day);
  const n = [s.protein, s.move, s.bed].filter((v) => v > 0).length;
  if (n < 2) return "open";
  if (n === 2) return "floor";
  return s.protein === 2 && s.move === 2 ? "good" : "normal";
}
export function hasEntry(day) {
  return !!day && ["weight", "protein", "move", "bed", "steps", "sleep"].some((k) => day[k] !== undefined && day[k] !== null);
}
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export function weekStats(days, monday) {
  const keys = weekKeys(monday);
  const vals = (f) => keys.map((k) => days[k] && days[k][f]).filter(has);
  const w = vals("weight");
  const lv = keys.map((k) => level(k, days[k]));
  return {
    keys, levels: lv,
    weight: avg(w), weighIns: w.length,
    sleep: avg(vals("sleep")), steps: avg(vals("steps")),
    logged: keys.filter((k) => hasEntry(days[k])).length,
    floorDays: lv.filter((l) => l !== "open").length,
    sessions: keys.filter((k) => days[k] && days[k].move === 2).length,
    proteinDays: keys.filter((k) => days[k] && days[k].protein === 2).length,
  };
}
// Ein Wochenschnitt zählt erst ab 4 Wiegetagen.
export function weightTrend(days, monday, weeks = 8) {
  return Array.from({ length: weeks }, (_, i) => {
    const m = addDays(monday, -7 * (weeks - 1 - i));
    const s = weekStats(days, m);
    return { monday: m, avg: s.weight, n: s.weighIns, valid: s.weighIns >= 4 };
  });
}
// Was die Schnitte bedeuten. Entspricht der Anpassungstabelle im Plan.
export function advice(days, monday, lastKey) {
  const t = weightTrend(days, monday, 4);
  const cur = t[3], prev = t[2];
  if (cur.n < 4) return `Noch ${4 - cur.n} ${4 - cur.n === 1 ? "Wiegetag" : "Wiegetage"} für einen brauchbaren Wochenschnitt. Ohne Waage bleibt das Feld einfach leer.`;
  if (!prev.valid) return "Erster brauchbarer Schnitt. Nächste Woche kannst du vergleichen.";
  const one = prev.avg - cur.avg;
  const two = t[1].valid ? (t[1].avg - cur.avg) / 2 : null;
  const three = t[0].valid ? (t[0].avg - cur.avg) / 3 : null;
  // In den ersten zwei Wochen geht zusätzlich Wasser verloren, deshalb zählt schnelle Abnahme erst danach.
  if (two !== null && t[0].valid && one > 0.9 && t[1].avg - prev.avg > 0.9) return "Mehr als 0,9 kg pro Woche, zwei Wochen in Folge. Iss etwa 200 kcal mehr am Tag.";
  if (three !== null && three < 0.25) {
    const f = [0, 1, 2].map((i) => weekStats(days, addDays(monday, -7 * i)).floorDays);
    return avg(f) >= 5
      ? "Weniger als 0,25 kg pro Woche über 3 Wochen, bei stabilem Minimum. Nimm unter der Woche 100 kcal weg: halb so viel Erdnussmus."
      : "Das Gewicht ist stabil. Lass die Kalorien, wie sie sind, und schaff zuerst 5 Minimum-Tage pro Woche.";
  }
  const word = one >= 0 ? "weniger" : "mehr";
  return `${Math.abs(one).toFixed(1).replace(".", ",")} kg ${word} als letzte Woche. Du musst nichts ändern.`;
}

// Nimmt 88,5 und 88.5. Leer ergibt null, Unsinn oder außerhalb des Bereichs NaN.
export function parseNum(s, lo, hi) {
  const t = String(s).trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  const n = parseFloat(t);
  return n >= lo && n <= hi ? n : NaN;
}

// Echtes Tempo in kg pro Woche über 3 Wochen. null, solange ein Schnitt fehlt.
export function measuredPace(days, monday) {
  const now = weekStats(days, monday).weighIns >= 4 ? monday : addDays(monday, -7);
  const t = weightTrend(days, now, 4);
  return t[0].valid && t[3].valid ? (t[0].avg - t[3].avg) / 3 : null;
}
// Kalorien pro Tag. Tage ohne Eintrag sind null und zählen nicht im Schnitt.
export function kcalWeek(entries, monday) {
  const sums = weekKeys(monday).map((k) => { const e = entries.filter((x) => x.date === k); return e.length ? Math.round(e.reduce((a, x) => a + (x.kcal || 0), 0)) : null; });
  const got = sums.filter((x) => x !== null);
  return { sums, days: got.length, avg: got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null };
}
