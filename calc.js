// Berechnungslogik — reine Funktionen, keine Seiteneffekte.
// Wird von der App UND von den automatisierten Tests (tests/calc.test.mjs) genutzt.
//
// Quellen:
//  - Grundumsatz: Mifflin-St Jeor (1990). Laut systematischem Review (Frankenfield et al.,
//    J Am Diet Assoc 2005) die zuverlässigste Gleichung, trifft den gemessenen Wert aber nur
//    bei einem Teil der Personen auf ±10 % genau.
//  - Aktivität: PAL-Werte der DGE (FAQ Energiezufuhr). +0,3 bei Sport 30–60 Min, 4–5× pro Woche.
//  - Tempo: 0,5–1 % Körpergewicht/Woche (Helms, Aragon & Fitschen 2014, JISSN);
//    max. 1–2 lb (≈0,9 kg)/Woche und Defizit max. 1000 kcal/Tag (NHLBI Guidelines 1998).
//  - Untergrenze: NHLBI-Diät-Untergrenze (Männer 1200, Frauen 1000 kcal/Tag) UND nie unter
//    dem eigenen Grundumsatz (zusätzliche konservative Annahme, kein Leitlinienwert).
//  - Protein: Plateau bei ~1,6 g/kg, oberes Konfidenzintervall 2,2 g/kg (Morton et al. 2018, BJSM).
//  - Fett: 25 % der Kalorien (liegt im Bereich 15–30 % aus Helms et al. 2014).
//  - 7700 kcal pro kg Körpergewicht: gängige Faustregel (Annahme, vereinfacht).

export const KCAL_PER_KG = 7700;

export const PAL_OPTIONS = [
  { value: 1.4, label: "1,4 · fast nur sitzend, kaum Bewegung" },
  { value: 1.5, label: "1,5 · überwiegend sitzend, etwas Alltagsbewegung (z. B. Rad zur Uni)" },
  { value: 1.6, label: "1,6 · sitzend + regelmäßig gehend/stehend (DGE-Beispiel: Studierende)" },
  { value: 1.7, label: "1,7 · wie 1,6, aber mehr auf den Beinen" },
  { value: 1.8, label: "1,8 · überwiegend gehende/stehende Tätigkeit" },
];

export const SPORT_BONUS = 0.3;               // DGE
export const RATE_MIN = 0.25;                 // % Körpergewicht pro Woche
export const RATE_MAX = 1.0;                  // Helms et al. 2014
export const MAX_KG_PER_WEEK = 0.9;           // NHLBI: 2 lb
export const MAX_DEFICIT = 1000;              // NHLBI
export const NHLBI_MIN_KCAL = { m: 1200, w: 1000 };
export const PROTEIN_MIN = 1.6;               // Morton 2018
export const PROTEIN_MAX = 2.2;
export const FAT_SHARE = 0.25;

export function bmrMifflin({ sex, weightKg, heightCm, age }) {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === "w" ? base - 161 : base + 5;
}

export function validateProfile(p) {
  const errors = [];
  if (!p) return ["Kein Profil"];
  if (p.sex !== "m" && p.sex !== "w") errors.push("Geschlecht fehlt");
  if (!(p.age >= 16 && p.age <= 99)) errors.push("Alter muss zwischen 16 und 99 liegen");
  if (!(p.heightCm >= 120 && p.heightCm <= 230)) errors.push("Größe muss zwischen 120 und 230 cm liegen");
  if (!(p.weightKg >= 35 && p.weightKg <= 300)) errors.push("Gewicht muss zwischen 35 und 300 kg liegen");
  if (!(p.pal >= 1.2 && p.pal <= 2.4)) errors.push("Aktivitätsfaktor ungültig");
  return errors;
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round10 = (x) => Math.round(x / 10) * 10;

export function computeTargets(p) {
  const errors = validateProfile(p);
  if (errors.length) return { ok: false, errors };

  const notes = [];
  const bmr = bmrMifflin(p);
  const pal = p.pal + (p.sportBonus ? SPORT_BONUS : 0);
  const tdee = bmr * pal;

  // Tempo
  let rate = Number.isFinite(p.ratePct) ? p.ratePct : 0.5;
  if (rate < RATE_MIN || rate > RATE_MAX) {
    notes.push(`Tempo auf ${RATE_MIN}–${RATE_MAX} % pro Woche begrenzt.`);
    rate = clamp(rate, RATE_MIN, RATE_MAX);
  }
  let kgWeek = (p.weightKg * rate) / 100;
  if (kgWeek > MAX_KG_PER_WEEK) {
    notes.push(`Max. ${MAX_KG_PER_WEEK.toString().replace(".", ",")} kg pro Woche (NHLBI).`);
    kgWeek = MAX_KG_PER_WEEK;
  }
  let deficit = (kgWeek * KCAL_PER_KG) / 7;
  if (deficit > MAX_DEFICIT) {
    notes.push(`Defizit auf ${MAX_DEFICIT} kcal/Tag begrenzt (NHLBI).`);
    deficit = MAX_DEFICIT;
  }

  // Untergrenze
  const floor = Math.max(bmr, NHLBI_MIN_KCAL[p.sex]);
  let kcal = tdee - deficit;
  if (tdee <= floor) {
    kcal = tdee;
    notes.push("Dein Bedarf liegt schon an der Untergrenze — Ziel = Erhaltung, kein Defizit.");
  } else if (kcal < floor) {
    kcal = floor;
    notes.push("Ziel auf die Untergrenze angehoben (nie unter Grundumsatz bzw. NHLBI-Minimum).");
  }
  const unrounded = kcal;
  kcal = round10(kcal);
  // Rundung darf weder unter die Untergrenze fallen noch das Defizit vergrößern
  if (kcal < unrounded && tdee > floor) kcal = Math.ceil(unrounded / 10) * 10;

  const deficitApplied = Math.max(0, tdee - kcal);
  const kgWeekApplied = (deficitApplied * 7) / KCAL_PER_KG;

  // Makros
  const pkg = clamp(Number.isFinite(p.proteinPerKg) ? p.proteinPerKg : 2.0, PROTEIN_MIN, PROTEIN_MAX);
  const protein = Math.round(p.weightKg * pkg);
  const fat = Math.round((kcal * FAT_SHARE) / 9);
  let carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  if (carbs < 0) {
    carbs = 0;
    notes.push("Protein + Fett füllen das Ziel bereits — Kohlenhydrate auf 0 gesetzt. Bitte Protein senken.");
  }

  return {
    ok: true, notes,
    bmr, pal, tdee, rate, deficit, floor, kcal,
    deficitApplied, kgWeekApplied,
    proteinPerKg: pkg, protein, fat, carbs,
  };
}

// ── Zielgewicht ───────────────────────────────────────────
// Kein Zielgewicht unter BMI 18,5 (WHO: Untergewicht).
export const minGoalKg = (heightCm) => Math.ceil(18.5 * (heightCm / 100) ** 2 * 10) / 10;

// Woche für Woche: Mit dem Gewicht sinkt der Verbrauch, bei gleichem Kalorienziel wird die Abnahme also langsamer.
export function goalForecast(p, kcal, fromKg) {
  const pal = p.pal + (p.sportBonus ? SPORT_BONUS : 0);
  let w = fromKg, weeks = 0;
  while (w > p.goalKg) {
    const deficit = bmrMifflin({ ...p, weightKg: w }) * pal - kcal;
    if (deficit < 100 || weeks >= 156) return { ok: false, stallsAt: w };
    const loss = Math.min((deficit * 7) / KCAL_PER_KG, MAX_KG_PER_WEEK);
    weeks += Math.min(1, (w - p.goalKg) / loss);
    w -= loss;
  }
  return { ok: true, weeks: Math.ceil(weeks) };
}

// ── Nährwerte ─────────────────────────────────────────────
// Lebensmittel: Werte pro 100 g. Vorlage: Werte pro Portion.
export function scaleNutrients(per, factor) {
  const r1 = (x) => Math.round(x * factor * 10) / 10;
  return { kcal: r1(per.kcal), protein: r1(per.protein), fat: r1(per.fat), carbs: r1(per.carbs) };
}

export function sumNutrients(list) {
  const t = list.reduce((a, e) => ({
    kcal: a.kcal + (e.kcal || 0), protein: a.protein + (e.protein || 0),
    fat: a.fat + (e.fat || 0), carbs: a.carbs + (e.carbs || 0),
  }), { kcal: 0, protein: 0, fat: 0, carbs: 0 });
  const r1 = (x) => Math.round(x * 10) / 10;
  return { kcal: r1(t.kcal), protein: r1(t.protein), fat: r1(t.fat), carbs: r1(t.carbs) };
}

// Plausibilität: Energie aus Makros (Atwater 4/4/9) vs. angegebene kcal
export function macroKcalMismatch(n) {
  const fromMacros = n.protein * 4 + n.carbs * 4 + n.fat * 9;
  if (n.kcal <= 0) return fromMacros > 20;
  return Math.abs(fromMacros - n.kcal) / n.kcal > 0.2 && Math.abs(fromMacros - n.kcal) > 30;
}

// Zahleneingabe mit deutschem Komma
export function parseNum(s) {
  if (typeof s === "number") return Number.isFinite(s) ? s : NaN;
  if (typeof s !== "string") return NaN;
  const t = s.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return parseFloat(t);
}

// ── Datum ─────────────────────────────────────────────────
// Lokales Datum (Gerätezeitzone) — NICHT toISOString(), das liefert UTC
// und würde Einträge zwischen 0 und 2 Uhr dem Vortag zuordnen.
export function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n, 12); // 12 Uhr: robust gegen Zeitumstellung
  return dateKey(dt);
}

export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
