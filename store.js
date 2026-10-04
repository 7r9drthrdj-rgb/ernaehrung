// Datenhaltung: alles lokal im Browser-Speicher dieses Geräts (kein Server, kein Konto).
// Ein Schlüssel, ein JSON-Objekt. Backup = genau dieses Objekt als Datei.

export const STORAGE_KEY = "ernaehrung.v1";
export const SCHEMA_VERSION = 1;

// Mealplan F1–F6 (Werte pro Portion, aus deinem Mealplan übernommen).
// Rein inhaltlich, keine persönlichen Daten — darf im öffentlichen Code stehen.
export const DEFAULT_TEMPLATES = [
  { id: "F1", name: "Frühstück (Hafer, Quark, Eier, Banane, PB)", kcal: 655, protein: 59, fat: 21, carbs: 59 },
  { id: "F2", name: "Snack (Quark + Apfel)", kcal: 195, protein: 28, fat: 1, carbs: 21 },
  { id: "F3", name: "Mittag (Hähnchen-Alfredo)", kcal: 533, protein: 51, fat: 11, carbs: 59 },
  { id: "F4", name: "Pre-Workout (Tortilla + Thunfisch)", kcal: 310, protein: 38, fat: 5, carbs: 27 },
  { id: "F5", name: "Abendessen (Linsen-Curry + Eier)", kcal: 490, protein: 40, fat: 13, carbs: 51 },
  { id: "F6", name: "Abend-Snack (Quark, Kakao, Honig)", kcal: 150, protein: 21, fat: 1, carbs: 9 },
];

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    profile: null,          // { sex, age, heightCm, weightKg, pal, sportBonus, ratePct, proteinPerKg }
    coach: null,            // { kcal, protein, fat, carbs } — nur Vergleich
    foods: [],              // { id, name, kcal, protein, fat, carbs (pro 100 g), portionG }
    templates: DEFAULT_TEMPLATES.map((t) => ({ ...t })), // pro Portion
    entries: [],            // { id, date, name, amountLabel, kcal, protein, fat, carbs, source, createdAt }
    days: {},               // { "YYYY-MM-DD": { fasting: true } }
    lastBackupAt: null,
  };
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const isNum = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;

function cleanNutrients(o) {
  return isNum(o.kcal) && isNum(o.protein) && isNum(o.fat) && isNum(o.carbs);
}

// Prüft eine geladene/importierte Struktur. Liefert { ok, state, problems }.
export function validateState(raw) {
  const problems = [];
  if (!raw || typeof raw !== "object") return { ok: false, problems: ["Keine gültige Datei"] };
  if (raw.version !== SCHEMA_VERSION) problems.push(`Unbekannte Version (${raw.version})`);
  const s = emptyState();
  s.profile = raw.profile && typeof raw.profile === "object" ? raw.profile : null;
  s.coach = raw.coach && typeof raw.coach === "object" ? raw.coach : null;
  s.lastBackupAt = typeof raw.lastBackupAt === "string" ? raw.lastBackupAt : null;
  s.days = raw.days && typeof raw.days === "object" ? raw.days : {};
  const arr = (k, check) => {
    if (!Array.isArray(raw[k])) { problems.push(`"${k}" fehlt`); return null; }
    const good = raw[k].filter(check);
    if (good.length !== raw[k].length) problems.push(`${raw[k].length - good.length} ungültige Einträge in "${k}" übersprungen`);
    return good;
  };
  const strId = (x) => x && typeof x.id === "string" && typeof x.name === "string";
  const foods = arr("foods", (f) => strId(f) && cleanNutrients(f));
  const templates = arr("templates", (t) => strId(t) && cleanNutrients(t));
  const entries = arr("entries", (e) => strId(e) && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && cleanNutrients(e));
  if (foods) s.foods = foods;
  if (templates) s.templates = templates;
  if (entries) s.entries = entries;
  const fatal = !entries || raw.version !== SCHEMA_VERSION;
  return { ok: !fatal, state: s, problems };
}

export function load() {
  let text;
  try { text = localStorage.getItem(STORAGE_KEY); } catch { return { state: emptyState(), error: "Speicher nicht lesbar" }; }
  if (!text) return { state: emptyState(), error: null };
  try {
    const v = validateState(JSON.parse(text));
    if (v.ok) return { state: v.state, error: v.problems.length ? v.problems.join("; ") : null };
  } catch { /* fällt durch */ }
  // Kaputte Daten nicht überschreiben, sondern beiseitelegen
  try { localStorage.setItem(STORAGE_KEY + ".kaputt." + Date.now(), text); } catch {}
  return { state: emptyState(), error: "Gespeicherte Daten waren beschädigt und wurden beiseitegelegt. Bitte letztes Backup importieren." };
}

export function save(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function backupText(state) {
  return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 1);
}
