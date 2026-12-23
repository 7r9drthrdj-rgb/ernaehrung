// Gym log: the plan's exercises, last time, best sets and when to go up. No DOM, no storage.
// log["YYYY-MM-DD"][plan][exerciseId] = [{ load, reps }]. `load` is kg, or the step for home ladders.
const ex = (id, name, sets, lo, hi, more = {}) => ({ id, name, sets, lo, hi, ...more });
export const PLANS = {
  push: { name: "Push", list: [ex("incline", "Incline chest press", 3, 6, 8), ex("shoulder", "Shoulder press", 3, 6, 8), ex("lateral", "Cable lateral raise", 3, 10, 12), ex("triceps", "Triceps pushdown", 2, 10, 12)] },
  pull: { name: "Pull", list: [ex("pullup-assist", "Assisted pull-up", 3, 5, 8, { assist: true }), ex("row", "Seated cable row", 3, 6, 8), ex("rear", "Reverse pec deck", 2, 10, 12), ex("curl", "Preacher curl", 2, 8, 10)] },
  legs: { name: "Legs", list: [ex("legpress", "Leg press", 3, 6, 8), ex("rdl", "Romanian deadlift", 3, 8, 10), ex("legcurl", "Seated leg curl", 2, 8, 10), ex("calf", "Calf raise", 2, 12, 15)] },
  home: { name: "Ladder", list: [
    ex("l-pull", "Pull-up ladder", 3, 0, 0, { steps: [["Dead hang", 30, "s"], ["Scapular pull", 10], ["Slow lowering, 5 s each", 5], ["Pull-up", 1], ["Pull-up", 5]] }),
    ex("l-push", "One-arm push-up ladder", 3, 0, 0, { steps: [["Push-up", 15], ["Push-up, feet on chair", 12], ["Staggered hands, per side", 8], ["Assisted one-arm, per side", 5], ["One-arm push-up", 1]] }),
    ex("l-squat", "Pistol squat ladder", 3, 0, 0, { steps: [["Squat", 20], ["Split squat, per side", 10], ["One-leg squat to chair, per side", 8], ["Pistol holding the door frame, per side", 5], ["Pistol squat", 1]] }),
  ] },
};
export const ROTATION = ["push", "pull", "legs"];
export const emptyGym = () => ({ log: {}, extra: { push: [], pull: [], legs: [] } });

export function exercises(gym, plan) {
  return [...PLANS[plan].list, ...(gym.extra[plan] || []).map((e) => ex(e.id, e.name, 3, 8, 12, { own: true }))];
}
const dates = (gym) => Object.keys(gym.log).sort();
// The next visit is always the next session in rotation, however long ago the last one was.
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
// All sessions of one exercise before a date, newest first.
export function history(gym, plan, id, before = "9999") {
  return dates(gym).filter((d) => d < before && gym.log[d][plan] && gym.log[d][plan][id]).reverse()
    .map((date) => ({ date, sets: gym.log[date][plan][id].filter(Boolean) })).filter((h) => h.sets.length);
}
// Heavier is better, except on the assisted machine, where less help is better. Then more reps.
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
// What to do today, from the plan's rule for adding weight.
export function hint(e, sessions) {
  if (!sessions.length) return e.steps ? "Start with step 1, or the highest step where you hit the target." : `First time: pick a weight you could lift ${e.hi + 2} times.`;
  const [last, prev] = sessions, load = last.sets[0].load;
  if (e.steps) {
    const target = e.steps[load - 1][1];
    if (load === e.steps.length && all(e, last, target)) return "Top of the ladder.";
    return all(e, last, target) && prev && prev.sets[0].load === load && all(e, prev, target) ? "Target hit on two days. Move up a step." : "Stay on this step.";
  }
  if (all(e, last, e.hi)) return e.assist ? "All sets at the top. Take one step less help." : "All sets at the top. Take the next small weight step.";
  return e.assist ? "Same help as last time. Aim for one more rep." : "Same weight as last time. Aim for one more rep.";
}
export function show(e, s) {
  if (e.steps) return `step ${s.load}, ${s.reps}${e.steps[s.load - 1][2] ? " s" : ""}`;
  return `${s.load} kg${e.assist ? " help" : ""} × ${s.reps}`;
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
