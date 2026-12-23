import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../calc.js";
import * as L from "../logic.js";
import * as G from "../gym.js";
import { ALL_TEMPLATES, addMenu, emptyState, validateState } from "../store.js";

const P = { sex: "m", age: 21, heightCm: 175, weightKg: 88.5, pal: 1.5, ratePct: 0.5, proteinPerKg: 2, goalKg: 80 };

test("Zielgewicht: Dauer von Hand nachgerechnet", () => {
  // Eine Woche: Grundumsatz 1878,75 × 1,5 = 2818,1; minus 2350 = 468,1; × 7 / 7700 = 0,426 kg
  assert.equal(C.goalForecast({ ...P, goalKg: 88.1 }, 2350, 88.5).weeks, 1);
  assert.equal(C.goalForecast({ ...P, goalKg: 88.0 }, 2350, 88.5).weeks, 2);
  const f = C.goalForecast(P, 2350, 88.5);
  assert.ok(f.ok && f.weeks > 8.5 / 0.426 && f.weeks < 8.5 / 0.3);
});
test("Zielgewicht: stagniert, wenn das Defizit aufgebraucht ist", () => {
  const f = C.goalForecast({ ...P, goalKg: 60 }, 2350, 88.5);
  assert.equal(f.ok, false); assert.ok(f.stallsAt > 60 && f.stallsAt < 88.5);
  assert.equal(C.minGoalKg(175), 56.7);
});
test("Gemessenes Tempo braucht volle Wochen", () => {
  const days = {};
  [88.5, 88.1, 87.7, 87.3].forEach((w, i) => L.weekKeys(L.addDays("2027-01-04", 7 * i)).slice(0, 4).forEach((k) => (days[k] = { weight: w })));
  assert.ok(Math.abs(L.measuredPace(days, "2027-01-25") - 0.4) < 1e-9);
  assert.ok(Math.abs(L.measuredPace(days, "2027-02-01") - 0.4) < 1e-9);
  assert.equal(L.measuredPace({}, "2027-01-25"), null);
});
test("Kalorien der Woche: leere Tage zählen nicht", () => {
  const k = L.kcalWeek([{ date: "2026-12-21", kcal: 700 }, { date: "2026-12-21", kcal: 800 }, { date: "2026-12-23", kcal: 2000 }, { date: "2026-12-28", kcal: 9 }], "2026-12-21");
  assert.deepEqual(k.sums, [1500, null, 2000, null, null, null, null]);
  assert.deepEqual([k.avg, k.days], [1750, 2]);
});
test("Ferien zählen als Familientage, bis der Alltag startet", () => {
  L.setStart(null); assert.equal(L.defaultType("2026-12-23"), "family"); assert.equal(L.defaultType("2026-12-24"), "fast");
  L.setStart("2027-01-04"); assert.equal(L.defaultType("2027-01-05"), "normal"); assert.equal(L.defaultType("2026-12-29"), "family");
});
test("Stufen des Tages", () => {
  L.setStart("2020-01-06");
  assert.equal(L.level("2026-12-23", { protein: 1, bed: true }), "floor");
  assert.equal(L.level("2026-12-23", { protein: 2, bed: true, move: 1 }), "normal");
  assert.equal(L.level("2026-12-24", { protein: 2, bed: true, move: 1 }), "good");
});
test("Menü wird einmal ergänzt, Gelöschtes bleibt gelöscht", () => {
  const s = emptyState(); addMenu(s); assert.equal(s.templates.length, ALL_TEMPLATES.length);
  s.templates = s.templates.filter((t) => t.id !== "M08");
  const again = validateState(JSON.parse(JSON.stringify(s))).state;
  assert.equal(addMenu(again), false); assert.equal(again.templates.some((t) => t.id === "M08"), false);
  for (const t of ALL_TEMPLATES) assert.equal(C.macroKcalMismatch(t), false, t.name);
});
test("Gym: Steigerung, Rotation, Prüfung", () => {
  const e = G.PLANS.push.list[0], day = (...r) => [{ date: "2027-01-05", sets: r.map((reps) => ({ load: 40, reps })) }];
  assert.match(G.hint(e, day(8, 8, 8)), /Gewichtsschritt/); assert.match(G.hint(e, day(8, 8, 7)), /Wiederholung mehr/);
  const g = G.emptyGym(); g.log["2027-01-05"] = { push: { incline: [{ load: 40, reps: 8 }] } };
  assert.equal(G.nextPlan(g, "2027-01-06"), "pull");
  assert.deepEqual(G.cleanGym({ log: { "2027-01-05": { push: { incline: [{ load: "x", reps: 1 }] } } } }), G.emptyGym());
});
