// Eine App: Heute, Essen, Gym, Woche, Mehr.
import * as L from "./logic.js";
import * as S from "./store.js";
import * as H from "./habitstore.js";
import { photos, shrink, b64 } from "./habitstore.js";
import { mountFood, openGoal, openDay, setPhotoEntry, fromTemplate, targets, goalText } from "./food.js";
import { gymView, clock, resetPlan } from "./gymview.js";
import { db, h, toast, saveFood, saveHabits, linkApps, setType, startRoutine, days, proteinOn, fmtDate, de, inField } from "./core.js";

const $ = (s) => document.querySelector(s);
let tab = "day", week = L.mondayOf(db.today), urls = [];
const FULL = "Nicht gespeichert: Der Speicher ist voll. Mach ein Backup unter „Mehr“.";

const TYPES = { normal: "Alltag", fast: "Fasten", family: "Familie", exam: "Prüfung" };
const LEVELS = { open: "Zwei kleine Gewohnheiten reichen", floor: "Minimum geschafft", normal: "Normaler Tag", good: "Guter Tag" };
const MOVE = {
  normal: ["Noch nicht", "10 Min.", "Gym"], fast: ["Noch nicht", "10 Min. Gehen"],
  family: ["Noch nicht", "10 Min."], exam: ["Noch nicht", "10 Min.", "Gym"],
};

/* ---------- Heute ---------- */
function set(field, value) {
  const d = (db.h.days[db.day] ||= {});
  if (value === null || value === undefined) delete d[field]; else d[field] = value;
  if (!saveHabits()) toast(FULL);
}
function seg(label, hint, options, value, pick) {
  return h("div.habit", {},
    h("div.label", {}, label, h("small", {}, hint)),
    h("div.seg", { role: "group", "aria-label": label }, options.map(([v, text]) =>
      h("button", { type: "button", "aria-pressed": String(value === v), onclick: () => { pick(value === v ? null : v); render(); } }, text))));
}
function number(id, label, unit, field, lo, hi, mode) {
  const now = () => inField((db.h.days[db.day] || {})[field]);
  const inp = h("input", {
    id, inputmode: mode, autocomplete: "off", placeholder: "–", value: now(),
    onchange: (e) => {
      const n = L.parseNum(e.target.value, lo, hi);
      if (Number.isNaN(n)) { toast(`${label}: Bitte eine Zahl von ${lo} bis ${de(hi)} eingeben.`); e.target.value = now(); return; }
      set(field, n === null ? null : field === "steps" ? Math.round(n) : n);
      renderLevel();
    },
    onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); },
  });
  return h("label.num", { for: id }, h("span", {}, label), h("span.box", {}, inp, h("i", {}, unit)));
}
function renderLevel() {
  const d = days()[db.day] || {}, lv = L.level(db.day, d), s = L.scores(db.day, d), el = $("#level");
  el.dataset.level = lv;
  el.replaceChildren(
    h("div.dots", { "aria-hidden": "true" }, [s.protein, s.move, s.bed].map((v) => h("i", { "data-v": String(v) }))),
    h("strong", {}, LEVELS[lv]));
}
function dayView() {
  const d = days()[db.day] || {}, type = L.dayType(db.day, d), grams = proteinOn(db.day);
  const late = db.day === db.today && L.dateKey(new Date()) !== db.today;
  const moveVal = type === "fast" || type === "family" ? (d.move ? 1 : d.move) : d.move;
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Vorheriger Tag", onclick: () => { db.day = L.addDays(db.day, -1); render(); } }, "‹"),
      h("h1", {}, db.day === db.today ? "Heute" : fmtDate(db.day, { weekday: "long" }), h("small", {}, fmtDate(db.day, { weekday: "short", day: "numeric", month: "long" }))),
      h("button.icon", { type: "button", "aria-label": "Nächster Tag", disabled: db.day >= db.today, onclick: () => { db.day = L.addDays(db.day, 1); render(); } }, "›")),
    late && h("p.note", {}, "Es ist nach Mitternacht, das zählt noch zum Vortag."),
    h("div.types", { role: "group", "aria-label": "Art des Tages" }, Object.entries(TYPES).map(([k, t]) =>
      h("button", { type: "button", "aria-pressed": String(k === type), onclick: () => { setType(db.day, k); render(); } }, t))),
    h("div#level", { "aria-live": "polite" }),
    h("section.card", {},
      h("h2", {}, "Morgens"),
      h("div.nums", {},
        number("weight", "Gewicht", "kg", "weight", 30, 300, "decimal"),
        number("sleep", "Geschlafen", "Std.", "sleep", 0, 24, "decimal")),
      seg("Schlafenszeit", "Gestern bis Mitternacht im Bett", [[true, "Ja"], [false, "Nein"]], d.bed, (v) => set("bed", v))),
    h("section.card", {},
      h("h2", {}, "Abends"),
      seg("Protein", grams ? `${grams} g in „Essen“ eingetragen` : type === "family" ? "Zuerst Protein auf den Teller" : "Mahlzeiten aus dem Menü", [[0, "Noch nicht"], [1, "2 Mahlz."], [2, "3 Mahlz."]], d.protein, (v) => set("protein", v)),
      seg("Bewegung", type === "fast" ? "Nach dem Iftar, kein Training" : "Gehen, Leiter oder Gym", MOVE[type].map((t, i) => [i, t]), moveVal, (v) => set("move", v)),
      type === "family" && h("label.check", {}, h("input", { type: "checkbox", checked: !!d.ladder, onchange: (e) => { set("ladder", e.target.checked || null); renderLevel(); } }), "Es war eine Leiter (Klimmzug, Liegestütz oder Kniebeuge)"),
      h("div.nums.one", {}, number("steps", "Schritte", "von 7.000", "steps", 0, 100000, "numeric"))),
    h("section.card", {},
      h("h2", {}, "Fotos vom Essen"),
      h("div#strip.strip", {},
        h("label.add", {}, h("input#photo", { type: "file", accept: "image/*", multiple: true, onchange: addPhotos }), h("b", { "aria-hidden": "true" }, "+"), "Foto"))),
    !db.n.menuStart && h("section.card", {},
      h("h2", {}, "Ferienmodus"),
      h("p", {}, "In den Ferien reicht das Minimum: zwei von Protein, 10 Minuten Bewegung und Bett bis Mitternacht. Ohne Waage bleibt das Gewicht leer."),
      h("div.stack", {}, h("button.btn.quiet", { type: "button", onclick: () => { toast(startRoutine() ? "Alltag gestartet. Dein Wochenmenü steht unter „Essen“." : FULL); render(); } }, "Ich bin zurück, Alltag starten"))),
  ];
}

/* ---------- Fotos ---------- */
async function addPhotos(e) {
  const day = db.day, files = [...e.target.files];
  e.target.value = "";
  let ok = 0;
  for (const f of files) {
    try {
      const data = await shrink(f);
      await photos.add({ id: S.uid(), date: day, at: new Date().toISOString(), data });
      ok++;
    } catch { toast("Ein Foto konnte nicht gespeichert werden."); }
  }
  if (ok && tab === "day" && db.day === day) { await showPhotos(); toast(ok === 1 ? "Foto gespeichert. Tipp darauf, um die Mahlzeit einzutragen." : `${ok} Fotos gespeichert.`); }
}
const entryOf = (p) => db.n.entries.find((e) => e.photoId === p.id);
function thumb(p, after) {
  const u = URL.createObjectURL(new Blob([p.data], { type: "image/jpeg" })), e = entryOf(p), kcal = e ? e.kcal : p.kcal;
  urls.push(u);
  const time = new Date(p.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return h("button.thumb", { type: "button", "aria-label": `Foto von ${time} Uhr öffnen`, onclick: () => viewer(p, u, after) }, h("img", { src: u, alt: "" }), h("span", {}, kcal ? `${de(kcal)} kcal` : time));
}
async function showPhotos() {
  const day = db.day, strip = $("#strip");
  let list = [];
  try { list = await photos.onDay(day); } catch { return; }
  if (db.day !== day || $("#strip") !== strip) return;
  strip.querySelectorAll(".thumb").forEach((n) => n.remove());
  strip.append(...list.sort((a, b) => a.at.localeCompare(b.at)).map((p) => thumb(p, showPhotos)));
}
const PROMPT = "Schätze Kalorien und Protein dieser Mahlzeit. Nenne jedes Lebensmittel mit wahrscheinlichem Gewicht und gib dann einen niedrigen, wahrscheinlichen und hohen Gesamtwert an. Frag mich nach Öl und Soßen, wenn du sie nicht erkennst.";
function viewer(p, u, after) {
  const e = entryOf(p);
  const kcal = h("input", { inputmode: "numeric", autocomplete: "off", placeholder: "–", value: inField(e ? e.kcal : p.kcal) });
  const prot = h("input", { inputmode: "numeric", autocomplete: "off", placeholder: "–", value: inField(e ? e.protein : null) });
  const pick = h("select", {}, h("option", { value: "" }, "Etwas anderes"), db.n.templates.map((t) => h("option", { value: t.id, selected: !!e && e.refId === t.id }, `${t.name}, ${de(t.kcal)} kcal`)));
  const keep = (partial) => {
    if (!setPhotoEntry(p, partial)) toast(FULL);
    const now = entryOf(p);
    kcal.value = inField(now && now.kcal); prot.value = inField(now && now.protein);
    changed = true;
  };
  let changed = false;
  pick.addEventListener("change", () => { const t = db.n.templates.find((x) => x.id === pick.value); keep(t ? fromTemplate(t) : null); });
  const own = () => {
    const k = L.parseNum(kcal.value, 1, 5000), g = L.parseNum(prot.value, 0, 500);
    if (Number.isNaN(k) || Number.isNaN(g)) return toast("Bitte Zahlen eingeben: Kalorien bis 5.000, Protein bis 500 g.");
    if (k === null) { if (entryOf(p) && g === null) keep(null); return; }
    pick.value = "";
    keep({ name: "Mahlzeit vom Foto", source: "quick", unit: "fix", amount: 1, base: { kcal: Math.round(k), protein: g || 0, fat: 0, carbs: 0 } });
  };
  kcal.addEventListener("change", own); prot.addEventListener("change", own);
  const file = new File([p.data], "essen.jpg", { type: "image/jpeg" });
  const canAsk = navigator.canShare && navigator.canShare({ files: [file] });
  // Die Frage liegt zusätzlich in der Zwischenablage: Manche Apps übernehmen beim Teilen nur das Bild.
  const ask = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(PROMPT).catch(() => {});
    navigator.share({ files: [file], text: PROMPT }).catch((x) => { if (x.name !== "AbortError") toast("Teilen hat nicht geklappt."); });
  };
  const dlg = h("dialog.viewer", { onclose: () => { dlg.remove(); if (changed) render(); } },
    h("img", { src: u, alt: `Essen am ${fmtDate(p.date, { day: "numeric", month: "long" })}` }),
    h("label.field", {}, "Was war es?", pick),
    h("div.nums", {},
      h("label.field", {}, "Kalorien", h("span.box", {}, kcal, h("i", {}, "kcal"))),
      h("label.field", {}, "Protein", h("span.box", {}, prot, h("i", {}, "g")))),
    h("p.note", {}, "Freiwillig. Was du hier wählst, steht auch unter „Essen“."),
    canAsk && h("button.btn.quiet.ask", { type: "button", onclick: ask }, "KI-App schätzen lassen"),
    h("div.row", {},
      h("button.btn.quiet", { type: "button", onclick: async () => {
        if (!confirm(entryOf(p) ? "Foto löschen? Die Mahlzeit bleibt unter „Essen“ eingetragen." : "Foto löschen?")) return;
        try { await photos.remove(p.id); } catch { return toast("Löschen hat nicht geklappt."); }
        changed = false; dlg.close(); after();
      } }, "Löschen"),
      h("button.btn", { type: "button", onclick: () => dlg.close() }, "Fertig")));
  $("#dialogs").append(dlg); dlg.showModal();
}

/* ---------- Woche ---------- */
const NS = "http://www.w3.org/2000/svg";
function s(tag, a, text) { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; }
function weightChart() {
  const t = L.weightTrend(db.h.days, week, 8), pts = t.map((p, i) => ({ ...p, i })).filter((p) => p.avg !== null);
  if (pts.length < 2) return h("p.note", {}, "Der Verlauf erscheint, sobald du in zwei Wochen gewogen hast.");
  const lo = Math.min(...pts.map((p) => p.avg)) - 0.4, hi = Math.max(...pts.map((p) => p.avg)) + 0.4;
  const X = (i) => 20 + i * 40, Y = (v) => 24 + (1 - (v - lo) / (hi - lo)) * 76;
  const svg = s("svg", { viewBox: "0 0 320 128", role: "img", "aria-label": `Gewicht im Wochenschnitt: ${pts.map((p) => de(p.avg, 1)).join("; ")} kg` });
  svg.append(s("polyline", { points: pts.map((p) => `${X(p.i)},${Y(p.avg)}`).join(" "), class: "line" }));
  pts.forEach((p, n) => {
    svg.append(s("circle", { cx: X(p.i), cy: Y(p.avg), r: 4.5, class: p.valid ? "pt" : "pt few" }));
    if (n === 0 || n === pts.length - 1) svg.append(s("text", { x: X(p.i), y: Y(p.avg) - 10, "text-anchor": "middle", class: "val" }, de(p.avg, 1)));
  });
  t.forEach((p, i) => { if (i % 2 === 1) svg.append(s("text", { x: X(i), y: 122, "text-anchor": "middle" }, fmtDate(p.monday, { day: "numeric", month: "short" }))); });
  return h("figure", {}, svg, h("figcaption", {}, "Wochenschnitt in kg. Hohle Punkte haben weniger als 4 Wiegetage."));
}
function kcalChart() {
  const k = L.kcalWeek(db.n.entries, week), T = targets(), goal = T && T.ok ? T.kcal : null;
  if (!k.days) return h("p.note", {}, "Noch keine Mahlzeiten in dieser Woche. Das Diagramm ist freiwillig, der Plan geht auch ohne.");
  const hi = Math.max(...k.sums.map((x) => x || 0), goal || 0) * 1.1, Y = (v) => 108 - (v / hi) * 88, keys = L.weekKeys(week);
  const svg = s("svg", { viewBox: "0 0 320 128", role: "img", "aria-label": `Kalorien pro Tag: ${keys.map((d, i) => `${fmtDate(d, { weekday: "long" })} ${k.sums[i] === null ? "kein Eintrag" : de(k.sums[i])}`).join(", ")}` });
  if (goal) svg.append(s("line", { x1: 8, x2: 312, y1: Y(goal), y2: Y(goal), class: "goal" }));
  k.sums.forEach((v, i) => {
    const x = 8 + i * 44;
    if (v !== null) svg.append(s("rect", { x: x + 6, y: Y(v), width: 28, height: Math.max(2, 108 - Y(v)), rx: 4, class: "colbar" }), s("text", { x: x + 20, y: Y(v) - 5, "text-anchor": "middle", class: "val" }, de(v)));
    svg.append(s("text", { x: x + 20, y: 124, "text-anchor": "middle" }, fmtDate(keys[i], { weekday: "short" })));
  });
  return h("figure", {}, svg, h("figcaption", {}, `Im Schnitt ${de(k.avg)} kcal an ${k.days} ${k.days === 1 ? "eingetragenem Tag" : "eingetragenen Tagen"}.${goal ? ` Gestrichelt: dein Ziel von ${de(goal)} kcal.` : ""} Tage ohne Eintrag zählen nicht mit.`));
}
function weekView() {
  const all = days(), st = L.weekStats(all, week), thisWeek = L.mondayOf(db.today), r = db.h.reviews[week] || {}, T = targets();
  const goal = T && T.ok ? goalText(T) : null;
  const stat = (v, l) => h("div.stat", {}, h("b", {}, v), h("span", {}, l));
  const area = (f, label, ph) => h("label.field", {}, label, h("textarea", {
    rows: 2, maxlength: 500, placeholder: ph,
    onchange: (e) => { (db.h.reviews[week] ||= { worked: "", change: "" })[f] = e.target.value.trim(); toast(saveHabits() ? "Rückblick gespeichert." : FULL); },
  }, r[f] || ""));
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Vorherige Woche", onclick: () => { week = L.addDays(week, -7); render(); } }, "‹"),
      h("h1", {}, week === thisWeek ? "Diese Woche" : "Woche", h("small", {}, `${fmtDate(week, { day: "numeric", month: "short" })} bis ${fmtDate(L.addDays(week, 6), { day: "numeric", month: "short" })}`)),
      h("button.icon", { type: "button", "aria-label": "Nächste Woche", disabled: week >= thisWeek, onclick: () => { week = L.addDays(week, 7); render(); } }, "›")),
    h("section.card", {},
      h("div.days", {}, st.keys.map((k, i) => h("button", {
        type: "button", "data-level": st.levels[i], disabled: k > db.today,
        "aria-label": `${fmtDate(k, { weekday: "long" })}: ${k > db.today ? "kommt noch" : L.hasEntry(all[k]) ? (st.levels[i] === "open" ? "eingetragen" : LEVELS[st.levels[i]]) : "nicht eingetragen"}`,
        onclick: () => { db.day = k; tab = "day"; render(); },
      }, h("i"), fmtDate(k, { weekday: "short" })))),
      h("p.lead", {}, h("b", {}, `${st.floorDays} von 7`), " Tagen mit Minimum. Peil 5 an."),
      h("div.stats", {},
        stat(st.weight === null ? "–" : `${de(st.weight, 1)} kg`, `Schnitt aus ${st.weighIns} ${st.weighIns === 1 ? "Wiegetag" : "Wiegetagen"}`),
        stat(st.sessions, "Gym-Einheiten"),
        stat(st.sleep === null ? "–" : `${de(st.sleep, 1)} Std.`, "Schlaf im Schnitt"),
        stat(st.steps === null ? "–" : de(Math.round(st.steps)), "Schritte im Schnitt"))),
    h("section.card", {}, h("h2", {}, "Kalorien"), kcalChart()),
    h("section.card", {}, h("h2", {}, "Gewicht"), weightChart(), h("p", {}, L.advice(all, week)),
      goal ? goal.map((g) => h("p", {}, g)) : h("button.link", { type: "button", onclick: () => { openGoal(); tab = "food"; render(); scrollTo(0, 0); } }, "Zielgewicht festlegen")),
    h("section.card", {},
      h("h2", {}, "Sonntagsrückblick, 5 Minuten"),
      area("worked", "Was hat funktioniert?", "Eine Sache reicht"),
      area("change", "Eine Änderung für nächste Woche", "Mach etwas einfacher")),
    h("section.card", {}, h("h2", {}, "Fotos dieser Woche"), h("div#strip.strip", {})),
  ];
}
async function weekPhotos() {
  const w = week, box = $("#strip");
  let list = [];
  try { list = await photos.between(w, L.addDays(w, 6)); } catch { return; }
  if (week !== w || $("#strip") !== box) return;
  box.replaceChildren(...(list.length ? list.sort((a, b) => a.at.localeCompare(b.at)).map((p) => thumb(p, weekPhotos)) : [h("p.note", {}, "Keine Fotos in dieser Woche.")]));
}

/* ---------- Mehr ---------- */
const RULES = [
  ["Ich habe nicht gekocht", "Thunfischteller oder Quark-Bowl"],
  ["Ich habe etwas anderes gegessen", "200 g Quark dazu, nächste Mahlzeit wie immer"],
  ["Ich schaffe es nicht ins Gym", "10 Minuten an der Türstange"],
  ["60 Minuten im Gym sind um", "Gehen, auch wenn Sätze fehlen"],
  ["Ich habe zwei Tage ausgelassen", "Morgen das Minimum, mehr nicht"],
  ["Ich habe vergessen einzutragen", "Lücke lassen, heute eintragen"],
];
const standalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
function moreView() {
  const last = db.n.lastBackupAt;
  return [
    h("header.nav", {}, h("h1", {}, "Mehr")),
    !standalone() && h("section.card", {}, h("h2", {}, "Auf den Home-Bildschirm"),
      h("p", {}, "Öffne die Seite in Safari, tipp auf Teilen, dann auf „Zum Home-Bildschirm“. Öffne die App danach nur über das Symbol: Safari und Symbol haben getrennte Speicher.")),
    h("section.card", {}, h("h2", {}, "Das Minimum"),
      h("p", {}, "Zwei davon machen einen erfolgreichen Tag: Protein bei 2 Mahlzeiten, 10 Minuten Bewegung, bis Mitternacht im Bett."),
      h("dl.rules", {}, RULES.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b))))),
    h("section.card", {}, h("h2", {}, "Backup"),
      h("p", {}, "Alles liegt nur auf diesem Handy: Essen, Gewohnheiten, Gym und Fotos. Sichere es alle paar Wochen in „Dateien“."),
      h("p.note", {}, last ? `Letztes Backup: ${new Date(last).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })}` : "Noch kein Backup."),
      h("div.stack", {},
        h("button.btn", { type: "button", onclick: () => backup(true) }, "Backup mit Fotos sichern"),
        h("button.btn.quiet", { type: "button", onclick: () => backup(false) }, "Backup ohne Fotos sichern"),
        h("label.btn.quiet", {}, "Backup laden", h("input", { type: "file", accept: "application/json,.json", onchange: restore }))),
      h("p.note", {}, "Lädt auch Backups der alten Habits-App und der alten Ernährungs-App. Dabei wird nur der jeweilige Teil ersetzt.")),
    h("section.card", {}, h("h2", {}, "Löschen"),
      h("div.stack", {}, h("button.btn.danger", { type: "button", onclick: wipe }, "Alle Daten und Fotos löschen"))),
    h("p.note.foot", {}, "Allgemeine Orientierung, keine ärztliche Beratung. Geh zum Arzt bei Schwindel, Brustschmerz, anhaltender Erschöpfung oder einer bekannten Erkrankung."),
  ];
}
async function backup(withPhotos) {
  try {
    const list = withPhotos ? (await photos.all()).map((p) => ({ id: p.id, date: p.date, at: p.at, kcal: p.kcal, jpeg: b64.to(p.data) })) : [];
    const now = new Date().toISOString();
    const file = new File([JSON.stringify({ app: "fitness", exportedAt: now, nutrition: { ...db.n, lastBackupAt: now }, habits: db.h, photos: list })], `fitness-backup-${L.dateKey(new Date())}.json`, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const u = URL.createObjectURL(file), a = h("a", { href: u, download: file.name });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
    }
    db.n.lastBackupAt = now; saveFood(); render(); toast("Backup erstellt.");
  } catch (e) { if (e.name !== "AbortError") toast("Das Backup hat nicht geklappt. Versuch es ohne Fotos."); }
}
// Drei Formate: diese App, die frühere Habits-App, die frühere Ernährungs-App.
function readBackup(raw) {
  if (!raw || typeof raw !== "object") return null;
  const both = raw.app === "fitness", out = { photos: [] };
  if (both || raw.app === "habits") { out.h = H.clean(both ? raw.habits : raw); if (!out.h) return null; }
  if (both || (!out.h && Array.isArray(raw.entries))) { const v = S.validateState(both ? raw.nutrition : raw); if (!v.ok) return null; out.n = v.state; }
  if (!out.h && !out.n) return null;
  out.photos = (Array.isArray(raw.photos) ? raw.photos : []).filter((p) => p && typeof p.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && typeof p.at === "string" && typeof p.jpeg === "string")
    .map((p) => ({ id: p.id, date: p.date, at: p.at, data: b64.from(p.jpeg), ...(Number.isInteger(p.kcal) && p.kcal > 0 && p.kcal <= 5000 ? { kcal: p.kcal } : {}) }));
  return out;
}
async function restore(e) {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let b = null;
  try { b = readBackup(JSON.parse(await f.text())); } catch { /* unten gemeldet */ }
  if (!b) return toast("Das ist kein passendes Backup. Es wurde nichts geändert.");
  const parts = [b.n && `${b.n.entries.length} Mahlzeiten`, b.h && `${Object.keys(b.h.days).length} Tage und ${Object.keys(b.h.gym.log).length} Trainings`].filter(Boolean).join(", ");
  const kept = b.n && b.h ? "" : b.h ? " Deine Mahlzeiten bleiben." : " Gewohnheiten und Gym bleiben.";
  if (!confirm(`Backup laden (${parts})? Es ersetzt diesen Teil auf dem Handy.${kept} Fotos werden ergänzt.`)) return;
  const old = { n: db.n, h: db.h };
  try {
    for (const p of b.photos) await photos.add(p);
    if (b.n) db.n = b.n;
    if (b.h) db.h = b.h;
    if (!saveFood() || !saveHabits()) throw new Error("voll");
    linkApps(); render(); toast("Backup geladen.");
  } catch {
    Object.assign(db, old); saveFood(); saveHabits();
    toast("Nicht geladen: Der Speicher ist voll. Deine Daten sind unverändert.");
  }
}
async function wipe() {
  if (!confirm("Alle Mahlzeiten, Gewohnheiten, Trainings und Fotos von diesem Handy löschen? Das lässt sich nicht rückgängig machen.")) return;
  db.n = S.emptyState(); db.h = H.empty(); saveFood(); saveHabits(); linkApps();
  try { await photos.clear(); } catch { /* keine Fotos da */ }
  render(); toast("Alles gelöscht.");
}

/* ---------- Rahmen ---------- */
function go(to) {
  tab = to;
  if (to === "food") openDay();
  if (to !== "week" && to !== "more") { db.day = db.today; resetPlan(); }
  if (to === "week") week = L.mondayOf(db.today);
  render(); scrollTo(0, 0);
}
function render() {
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  const app = $("#app");
  app.className = tab === "food" ? "nu" : "ha";
  app.onclick = null;
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false"));
  if (tab === "food") { app.replaceChildren(); return mountFood(app, go); }
  const view = { day: dayView, gym: () => gymView(render), week: weekView, more: moreView }[tab];
  app.replaceChildren(...view().filter(Boolean));
  if (tab === "day") { renderLevel(); showPhotos(); }
  if (tab === "gym") clock();
  if (tab === "week") weekPhotos();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => go(b.dataset.tab)));
// Am neuen Tag wieder geöffnet: dorthin springen.
document.addEventListener("visibilitychange", () => {
  const t = L.logicalToday();
  if (!document.hidden && t !== db.today) { db.today = db.day = t; week = L.mondayOf(t); resetPlan(); render(); }
});
render();
if (db.problems.length) toast(db.problems[0]);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
