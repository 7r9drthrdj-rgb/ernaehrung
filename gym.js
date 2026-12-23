// Gym-Log: Übungen des Plans, letztes Mal, Bestwerte und wann du steigerst. Kein DOM, kein Speicher.
// log["YYYY-MM-DD"][plan][exerciseId] = [{ load, reps }]. `load` ist kg oder bei den Leitern die Stufe.
const ex = (id, name, sets, lo, hi, more = {}) => ({ id, name, sets, lo, hi, ...more });
export const PLANS = {
  push: { name: "Push", list: [ex("incline", "Schrägbank-Brustpresse", 3, 6, 8), ex("shoulder", "Schulterpresse", 3, 6, 8), ex("lateral", "Seitheben am Kabel", 3, 10, 12), ex("triceps", "Trizepsdrücken am Kabel", 2, 10, 12)] },
  pull: { name: "Pull", list: [ex("pullup-assist", "Klimmzug mit Unterstützung", 3, 5, 8, { assist: true }), ex("row", "Rudern am Kabel, sitzend", 3, 6, 8), ex("rear", "Reverse Butterfly", 2, 10, 12), ex("curl", "Preacher Curl", 2, 8, 10)] },
  legs: { name: "Legs", list: [ex("legpress", "Beinpresse", 3, 6, 8), ex("rdl", "Rumänisches Kreuzheben", 3, 8, 10), ex("legcurl", "Beinbeuger, sitzend", 2, 8, 10), ex("calf", "Wadenheben", 2, 12, 15)] },
  home: { name: "Leiter", list: [
    ex("l-pull", "Klimmzug-Leiter", 3, 0, 0, { steps: [["Aushängen", 30, "s"], ["Schulterblatt-Züge", 10], ["Langsam ablassen, je 5 s", 5], ["Klimmzug, 1 sauberer", 1], ["Klimmzug", 5]] }),
    ex("l-push", "Leiter zum einarmigen Liegestütz", 3, 0, 0, { steps: [["Liegestütz", 15], ["Liegestütz, Füße auf dem Stuhl", 12], ["Hände versetzt, pro Seite", 8], ["Einarmig mit Hilfe, pro Seite", 5], ["Einarmiger Liegestütz", 1]] }),
    ex("l-squat", "Pistol-Squat-Leiter", 3, 0, 0, { steps: [["Kniebeuge", 20], ["Split Squat, pro Seite", 10], ["Einbeinig auf den Stuhl, pro Seite", 8], ["Pistol am Türrahmen, pro Seite", 5], ["Pistol Squat", 1]] }),
  ] },
};
export const ROTATION = ["push", "pull", "legs"];
export const emptyGym = () => ({ log: {}, extra: { push: [], pull: [], legs: [] } });

export function exercises(gym, plan) {
  return [...PLANS[plan].list, ...(gym.extra[plan] || []).map((e) => ex(e.id, e.name, 3, 8, 12, { own: true }))];
}
const dates = (gym) => Object.keys(gym.log).sort();
// Der nächste Besuch ist immer die nächste Einheit der Rotation, egal wie lange der letzte her ist.
export function nextPlan(gym, today) {
  const now = gym.log[today] && ROTATION.find((p) => gym.log[today][p]);
  if (now) return now;
  for (const d of dates(gym).reverse()) {
    if (d >= today) continue;
    const p = ROTATION.filter((r) => gym.log[d][r]).pop();
    if (p) return ROTATION[(ROTATION.indexOf(p) + 1) % 3];
  }
  return "push";
}
// Alle Einheiten einer Übung vor einem Datum, neueste zuerst.
export function history(gym, plan, id, before = "9999") {
  return dates(gym).filter((d) => d < before && gym.log[d][plan] && gym.log[d][plan][id]).reverse()
    .map((date) => ({ date, sets: gym.log[date][plan][id].filter(Boolean) })).filter((h) => h.sets.length);
}
// Schwerer ist besser, an der Klimmzugmaschine ist weniger Hilfe besser. Danach zählen Wiederholungen.
export function better(e, a, b) {
  if (!b) return true;
  if (a.load !== b.load) return e.assist ? a.load < b.load : a.load > b.load;
  return a.reps > b.reps;
}
export function best(e, sessions) {
  let top = null;
  for (const s of sessions) for (const set of s.sets) if (better(e, set, top) || (top && !better(e, top, set))) top = { ...set, date: s.date };
  return top;
}
const all = (e, s, reps) => s.sets.length >= e.sets && s.sets.every((x) => x.load === s.sets[0].load && x.reps >= reps);
// Was heute dran ist, nach der Steigerungsregel im Plan.
export function hint(e, sessions) {
  if (!sessions.length) return e.steps ? "Fang mit Stufe 1 an oder mit der höchsten Stufe, auf der du das Ziel schaffst." : `Erstes Mal: Nimm ein Gewicht, das du ${e.hi + 2}-mal schaffen würdest.`;
  const [last, prev] = sessions, load = last.sets[0].load;
  if (e.steps) {
    const target = e.steps[load - 1][1];
    if (load === e.steps.length && all(e, last, target)) return "Oberste Stufe erreicht.";
    return all(e, last, target) && prev && prev.sets[0].load === load && all(e, prev, target) ? "Ziel an zwei Tagen geschafft. Geh eine Stufe höher." : "Bleib auf dieser Stufe.";
  }
  if (all(e, last, e.hi)) return e.assist ? "Alle Sätze am oberen Ende. Nimm eine Stufe weniger Hilfe." : "Alle Sätze am oberen Ende. Nimm den nächsten kleinen Gewichtsschritt.";
  return e.assist ? "Gleiche Hilfe wie letztes Mal. Versuch eine Wiederholung mehr." : "Gleiches Gewicht wie letztes Mal. Versuch eine Wiederholung mehr.";
}
export function show(e, s) {
  if (e.steps) return `Stufe ${s.load}, ${s.reps}${e.steps[s.load - 1][2] ? " s" : ""}`;
  return `${String(s.load).replace(".", ",")} kg${e.assist ? " Hilfe" : ""} × ${s.reps}`;
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export function cleanGym(raw) {
  const g = emptyGym();
  if (!raw || typeof raw !== "object") return g;
  for (const p of ROTATION) for (const e of (raw.extra && Array.isArray(raw.extra[p]) ? raw.extra[p] : [])) {
    if (e && /^x-[a-z0-9]{1,20}$/.test(e.id) && typeof e.name === "string" && e.name.trim()) g.extra[p].push({ id: e.id, name: e.name.trim().slice(0, 40) });
  }
  for (const [d, day] of Object.entries(raw.log || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !day || typeof day !== "object") continue;
    const out = {};
    for (const p of Object.keys(PLANS)) {
      for (const e of exercises(g, p)) {
        const sets = day[p] && day[p][e.id];
        if (!Array.isArray(sets)) continue;
        const ok = sets.slice(0, 10).map((s) => (s && typeof s.load === "number" && (e.steps ? int(s.load, 1, e.steps.length) : s.load >= 0 && s.load <= 600) && int(s.reps, 1, 600) ? { load: s.load, reps: s.reps } : null));
        if (ok.some(Boolean)) (out[p] ||= {})[e.id] = ok;
      }
    }
    if (typeof day.start === "string" && !Number.isNaN(Date.parse(day.start))) out.start = day.start;
    if (Object.keys(out).some((k) => k !== "start")) g.log[d] = out;
  }
  return g;
}
