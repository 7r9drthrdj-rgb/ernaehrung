// Pure logic: dates, day types, level of a day, weekly numbers. No DOM, no storage.
export const STEP_TARGET = 7000;

export function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function toDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12); // noon: safe across clock changes
}
export function addDays(key, n) {
  const d = toDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
// Between midnight and 03:59 you are still finishing the previous day.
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
// Default day type: Mon/Thu fast, Sat/Sun family weekend. The user can change it per day.
export function defaultType(key) {
  const wd = toDate(key).getDay();
  if (wd === 1 || wd === 4) return "fast";
  if (wd === 0 || wd === 6) return "family";
  return "normal";
}
export function dayType(key, day) {
  return (day && day.type) || defaultType(key);
}

const has = (x) => typeof x === "number" && Number.isFinite(x);

// Each habit scores 0 (no), 1 (small), 2 (full).
export function scores(key, day = {}) {
  const type = dayType(key, day);
  const protein = day.protein || 0;
  let move = day.move || 0;
  if (has(day.steps) && day.steps >= STEP_TARGET) move = Math.max(move, type === "family" ? 2 : 1);
  // On fasting days and in exam weeks, ten minutes is already the full amount.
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
// Weekly averages count only with at least 4 weigh-ins.
export function weightTrend(days, monday, weeks = 8) {
  return Array.from({ length: weeks }, (_, i) => {
    const m = addDays(monday, -7 * (weeks - 1 - i));
    const s = weekStats(days, m);
    return { monday: m, avg: s.weight, n: s.weighIns, valid: s.weighIns >= 4 };
  });
}
// What the averages say. Mirrors the adjustment table of the plan.
export function advice(days, monday, lastKey) {
  const t = weightTrend(days, monday, 4);
  const cur = t[3], prev = t[2];
  if (cur.n < 4) return `Weigh in on ${4 - cur.n} more ${4 - cur.n === 1 ? "day" : "days"} this week for a usable average.`;
  if (!prev.valid) return "First usable average. Next week you can compare.";
  const one = prev.avg - cur.avg;
  const two = t[1].valid ? (t[1].avg - cur.avg) / 2 : null;
  const three = t[0].valid ? (t[0].avg - cur.avg) / 3 : null;
  // The first two weeks lose extra water, so fast loss counts only after that.
  if (two !== null && t[0].valid && one > 0.9 && t[1].avg - prev.avg > 0.9) return "Losing more than 0.9 kg a week, two weeks running. Eat about 200 kcal more a day.";
  if (three !== null && three < 0.25) {
    const f = [0, 1, 2].map((i) => weekStats(days, addDays(monday, -7 * i)).floorDays);
    return avg(f) >= 5
      ? "Less than 0.25 kg a week over 3 weeks, with a solid floor. Take 100 kcal off weekdays: half the peanut butter."
      : "Weight is steady. Leave the calories alone and aim for 5 floor days a week first.";
  }
  const word = one >= 0 ? "down" : "up";
  return `${Math.abs(one).toFixed(1)} kg ${word} on last week. No change needed yet.`;
}

// Accepts 88,5 and 88.5. Empty gives null, nonsense or out of range gives NaN.
export function parseNum(s, lo, hi) {
  const t = String(s).trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  const n = parseFloat(t);
  return n >= lo && n <= hi ? n : NaN;
}
