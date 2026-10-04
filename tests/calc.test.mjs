// Ausführen: node --test tests/
// Erwartungswerte wurden unabhängig per Hand bzw. in Python nachgerechnet (siehe README).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bmrMifflin, computeTargets, scaleNutrients, sumNutrients, parseNum,
  dateKey, addDays, daysBetween, macroKcalMismatch, validateProfile,
} from "../calc.js";

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test("Profil 1 (Mann, 21 J, 175 cm, 90 kg, PAL 1,5, 0,5 %/Woche)", () => {
  const r = computeTargets({ sex: "m", age: 21, heightCm: 175, weightKg: 90, pal: 1.5, ratePct: 0.5, proteinPerKg: 2.0 });
  assert.equal(r.ok, true);
  near(r.bmr, 1893.75);
  near(r.tdee, 2840.625);
  assert.equal(r.kcal, 2350);
  assert.equal(r.protein, 180);
  assert.equal(r.fat, 65);
  assert.equal(r.carbs, 261);
  assert.deepEqual(r.notes, []);
});

test("Profil 2 (Frau, 30 J, 165 cm, 70 kg, PAL 1,4)", () => {
  const r = computeTargets({ sex: "w", age: 30, heightCm: 165, weightKg: 70, pal: 1.4, ratePct: 0.5, proteinPerKg: 1.8 });
  near(r.bmr, 1420.25);
  near(r.tdee, 1988.35);
  assert.equal(r.kcal, 1610); // 1603,35 → auf 10 aufgerundet (Defizit nie größer als gewählt)
  assert.equal(r.protein, 126);
  assert.equal(r.fat, 45);
  assert.equal(r.carbs, 175);
});

test("Untergrenze greift: Ziel nie unter Grundumsatz, Rundung nicht darunter", () => {
  const r = computeTargets({ sex: "w", age: 25, heightCm: 160, weightKg: 55, pal: 1.4, ratePct: 1.0 });
  near(r.bmr, 1264);
  assert.equal(r.kcal, 1270);
  assert.ok(r.kcal >= r.floor);
  assert.ok(r.notes.some((n) => n.includes("Untergrenze")));
});

test("Tempo-Schutz: 0,9 kg/Woche und 1000 kcal Defizit sind harte Grenzen", () => {
  const r = computeTargets({ sex: "m", age: 35, heightCm: 185, weightKg: 140, pal: 1.6, sportBonus: true, ratePct: 1.0 });
  near(r.pal, 1.9);
  assert.equal(r.kcal, 3550); // 4533,88 − 990 = 3543,88 → aufgerundet
  assert.equal(r.fat, 99);
  assert.equal(r.carbs, 385);
  assert.ok(r.deficitApplied <= 1000);
  assert.ok(r.kgWeekApplied <= 0.9 + 1e-9);
});

test("Zu hohes Wunschtempo und Protein werden begrenzt", () => {
  const r = computeTargets({ sex: "m", age: 21, heightCm: 175, weightKg: 90, pal: 1.5, ratePct: 2.0, proteinPerKg: 3.0 });
  assert.equal(r.rate, 1.0);
  assert.equal(r.kcal, 1900);
  assert.equal(r.protein, 198);
  assert.ok(r.notes.length >= 2);
});

test("Ungültiges Profil wird abgelehnt statt falsch gerechnet", () => {
  assert.equal(computeTargets({ sex: "m", age: 21, heightCm: 175, weightKg: NaN, pal: 1.5 }).ok, false);
  assert.ok(validateProfile({ sex: "x", age: 5, heightCm: 10, weightKg: 1, pal: 9 }).length >= 4);
  assert.equal(computeTargets(null).ok, false);
});

test("Mifflin-St Jeor Frau = Mann − 166", () => {
  const p = { weightKg: 80, heightCm: 180, age: 40 };
  near(bmrMifflin({ ...p, sex: "m" }) - bmrMifflin({ ...p, sex: "w" }), 166);
});

test("Nährwerte skalieren und summieren", () => {
  const per100 = { kcal: 368, protein: 13.5, fat: 7, carbs: 58.7 }; // Beispielwerte
  assert.deepEqual(scaleNutrients(per100, 0.8), { kcal: 294.4, protein: 10.8, fat: 5.6, carbs: 47 });
  assert.deepEqual(sumNutrients([{ kcal: 100.04, protein: 1 }, { kcal: 0.03, fat: 2 }]), { kcal: 100.1, protein: 1, fat: 2, carbs: 0 });
  assert.deepEqual(sumNutrients([]), { kcal: 0, protein: 0, fat: 0, carbs: 0 });
});

test("Plausibilitätscheck kcal vs. Makros", () => {
  assert.equal(macroKcalMismatch({ kcal: 655, protein: 59, carbs: 59, fat: 21 }), false); // F1
  assert.equal(macroKcalMismatch({ kcal: 100, protein: 50, carbs: 50, fat: 10 }), true);
});

test("Zahleneingabe: Komma, Leerzeichen, Müll", () => {
  assert.equal(parseNum("1,5"), 1.5);
  assert.equal(parseNum(" 90 "), 90);
  assert.ok(Number.isNaN(parseNum("-3")));
  assert.ok(Number.isNaN(parseNum("abc")));
  assert.ok(Number.isNaN(parseNum("")));
  assert.ok(Number.isNaN(parseNum("1,2,3")));
});

test("Datum: lokale Mitternacht, Monats-/Jahreswechsel, Zeitumstellung", () => {
  // 00:30 Ortszeit muss der NEUE Tag sein (toISOString würde in DE den Vortag liefern)
  assert.equal(dateKey(new Date(2026, 9, 5, 0, 30)), "2026-10-05");
  assert.equal(dateKey(new Date(2026, 9, 4, 23, 59)), "2026-10-04");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-03-28", 1), "2026-03-29"); // Sommerzeit-Beginn EU 2026
  assert.equal(addDays("2026-10-25", 1), "2026-10-26"); // Winterzeit-Beginn EU 2026
  assert.equal(daysBetween("2026-10-01", "2026-10-08"), 7);
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
});
