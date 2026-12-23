// Gym-Ansicht: Sätze eintragen, letztes Mal, Bestwerte.
import * as L from "./logic.js";
import * as G from "./gym.js";
import { db, h, toast, saveHabits, fmtDate, inField } from "./core.js";

const $ = (s) => document.querySelector(s);
let plan = null;
export const resetPlan = () => { plan = null; };

function saveSet(e, i, value) {
  const day = (db.h.gym.log[db.day] ||= {}), sets = ((day[plan] ||= {})[e.id] ||= []);
  while (sets.length < i) sets.push(null);
  sets[i] = value;
  if (!sets.some(Boolean)) delete day[plan][e.id];
  if (!Object.keys(day[plan]).length) delete day[plan];
  if (value) {
    const d = db.h.days[db.day] || {};
    db.h.days[db.day] = d;
    if (plan === "home") {
      if (!d.move) d.move = 1;
      if (L.dayType(db.day, d) === "family") d.ladder = true;
    } else {
      d.move = 2;
      if (db.day === db.today && !day.start) day.start = new Date().toISOString();
    }
  }
  if (!Object.keys(day).some((k) => k !== "start")) delete db.h.gym.log[db.day];
  if (!saveHabits()) toast("Nicht gespeichert: Der Speicher ist voll. Mach ein Backup unter „Mehr“.");
}
function exercise(e) {
  const past = G.history(db.h.gym, plan, e.id, db.day), last = past[0], record = G.best(e, past);
  const now = () => ((db.h.gym.log[db.day] || {})[plan] || {})[e.id] || [];
  const first = now().find(Boolean);
  let step = e.steps ? (first ? first.load : last ? last.sets[0].load : 1) : null;
  const n = Math.max(e.sets, now().length), sets = h("div.sets"), pr = h("p.pr", { "aria-live": "polite" });
  const unit = () => (e.steps && e.steps[step - 1][2] ? "s" : "Wdh.");
  const mark = () => {
    const top = G.best(e, [{ date: db.day, sets: now().filter(Boolean) }]);
    pr.textContent = top && record && G.better(e, top, record) ? `Neuer Bestwert: ${G.show(e, top)}` : "";
  };
  // Zeilen werden einmal gebaut und danach nur aufgefrischt. Neuzeichnen würde das Feld entfernen, das gerade angetippt wird.
  const rows = Array.from({ length: n }, (_, i) => {
    const field = (label, mode) => h("input", { "aria-label": `${e.name}, Satz ${i + 1}, ${label}`, inputmode: mode, autocomplete: "off" });
    const kg = e.steps ? null : field("Gewicht", "decimal"), reps = field("Wiederholungen", "numeric"), unitText = h("i"), ok = h("button.ok", { type: "button" }, "✓");
    let changedAt = 0;
    const usable = () => { const was = last && (last.sets[i] || last.sets[last.sets.length - 1]); return was && (!e.steps || was.load === step) ? was : null; };
    // Leeres Gewicht: vom Satz davor übernehmen, sonst vom letzten Mal.
    const guess = () => { const b = now().slice(0, i).filter(Boolean).pop(); return b ? b.load : usable() ? usable().load : null; };
    const refresh = () => {
      const s = now()[i];
      if (s) { if (kg) kg.value = inField(s.load); reps.value = s.reps; }
      if (kg) kg.placeholder = inField(guess()) || "–";
      reps.placeholder = usable() ? usable().reps : "–";
      unitText.textContent = unit();
      ok.setAttribute("aria-pressed", String(!!s));
      ok.setAttribute("aria-label", s ? `Satz ${i + 1} löschen` : `Satz ${i + 1} erledigt`);
    };
    const put = (value) => { saveSet(e, i, value); if (!value) { if (kg) kg.value = ""; reps.value = ""; } rows.forEach((r) => r.refresh()); mark(); clock(); };
    const store = (fill) => {
      const s = now()[i];
      let load = e.steps ? step : L.parseNum(kg.value, 0, 600), r = L.parseNum(reps.value, 1, 600);
      if (Number.isNaN(load) || Number.isNaN(r)) return toast("Bitte eine Zahl eingeben, zum Beispiel 42,5 kg und 8 Wiederholungen.");
      if (fill && r === null && usable()) r = usable().reps;
      if (load === null) load = guess();
      if (r === null && s) return put(null);
      if (r === null || load === null) { if (fill || r !== null) toast("Trag zuerst Gewicht und Wiederholungen ein."); return; }
      put({ load, reps: Math.max(1, Math.round(r)) });
    };
    const edited = () => { const s = now()[i]; return !s || (kg && L.parseNum(kg.value, 0, 600) !== s.load) || L.parseNum(reps.value, 1, 600) !== s.reps; };
    if (kg) kg.addEventListener("change", () => { if (now()[i]) { changedAt = Date.now(); store(); } });
    reps.addEventListener("change", () => { changedAt = Date.now(); store(); });
    for (const f of [kg, reps]) if (f) f.addEventListener("keydown", (ev) => { if (ev.key === "Enter") f.blur(); });
    // Das Verlassen des Feldes hat den Satz schon gespeichert. Dieser Tipp auf ✓ darf ihn nicht löschen.
    ok.addEventListener("click", () => { if (edited()) store(true); else if (Date.now() - changedAt > 700) put(null); });
    const el = h(e.steps ? "div.set.two" : "div.set", {}, String(i + 1), kg && h("span.box", {}, kg, h("i", {}, "kg")), h("span.box", {}, reps, unitText), ok);
    return { el, refresh };
  });
  sets.append(...rows.map((r) => r.el));
  const redraw = () => { rows.forEach((r) => r.refresh()); mark(); };
  const target = h("p.note", {}), goal = () => {
    if (!e.steps) target.textContent = `${e.sets} × ${e.lo}–${e.hi}${e.assist ? ". Trag die Hilfe in kg ein, weniger ist besser" : ""}`;
    else target.textContent = `Ziel: ${e.sets} × ${e.steps[step - 1][1]} ${unit()}`;
  };
  goal(); redraw();
  return h("section.card.ex", {}, h("h2", {}, e.name), target,
    last && h("p.note", {}, `Letztes Mal, ${fmtDate(last.date, { day: "numeric", month: "short" })}: ${last.sets.map((x) => G.show(e, x)).join(", ")}`),
    h("p.hint", {}, G.hint(e, past)),
    e.steps && h("select", { "aria-label": `${e.name}, Stufe`, onchange: (ev) => {
      step = Number(ev.target.value);
      const day = db.h.gym.log[db.day], cu = day && day[plan] && day[plan][e.id];
      if (cu) { cu.forEach((x) => { if (x) x.load = step; }); saveHabits(); }
      goal(); redraw();
    } }, e.steps.map((x, i) => h("option", { value: i + 1, selected: i + 1 === step }, `Stufe ${i + 1}: ${x[0]}`))),
    sets, pr,
    past.length > 0 && h("details", {}, h("summary", {}, `Bestwert: ${G.show(e, record)}. Verlauf anzeigen`), past.slice(0, 8).map((x) => h("p", {}, `${fmtDate(x.date, { day: "numeric", month: "short" })}: ${x.sets.map((y) => G.show(e, y)).join(", ")}`))));
}
export function clock() {
  const el = $("#clock"), start = (db.h.gym.log[db.day] || {}).start;
  if (!el) return;
  const t = (ms) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  // Vor dem ersten Satz liegen etwa 5 Minuten Aufwärmen, es bleiben also 55 Minuten der Stunde.
  el.textContent = plan !== "home" && db.day === db.today && start ? `Erster Satz um ${t(Date.parse(start))} Uhr. Geh spätestens um ${t(Date.parse(start) + 55 * 60000)} Uhr, auch wenn Sätze fehlen.` : "";
}
export function gymView(redraw) {
  plan ||= G.nextPlan(db.h.gym, db.day);
  const type = L.dayType(db.day, db.h.days[db.day]), next = G.nextPlan(db.h.gym, db.day);
  const name = h("input.text", { "aria-label": "Name der Übung", placeholder: "Weitere Übung", maxlength: 40, autocomplete: "off" });
  const add = () => {
    const v = name.value.trim();
    if (!v) return;
    db.h.gym.extra[plan].push({ id: `x-${Date.now().toString(36)}`, name: v });
    saveHabits(); redraw();
  };
  const bests = Object.keys(G.PLANS).flatMap((p) => G.exercises(db.h.gym, p).map((e) => [e, G.best(e, G.history(db.h.gym, p, e.id))])).filter(([, b]) => b);
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Vorheriger Tag", onclick: () => { db.day = L.addDays(db.day, -1); plan = null; redraw(); } }, "‹"),
      h("h1", {}, "Gym", h("small", {}, db.day === db.today ? "Heute" : fmtDate(db.day, { weekday: "short", day: "numeric", month: "long" }))),
      h("button.icon", { type: "button", "aria-label": "Nächster Tag", disabled: db.day >= db.today, onclick: () => { db.day = L.addDays(db.day, 1); plan = null; redraw(); } }, "›")),
    h("div.types", { role: "group", "aria-label": "Einheit" }, Object.entries(G.PLANS).map(([k, p]) =>
      h("button", { type: "button", "aria-pressed": String(k === plan), onclick: () => { plan = k; redraw(); } }, p.name))),
    h("p.lead", {}, type === "fast" ? "Fastentag: kein Training. 10 Minuten Spaziergang nach dem Iftar reichen." : plan === "home" ? "Eine Leiter reicht. 10 Minuten." : plan === next ? "Das ist deine nächste Einheit. Tipp auf ✓, um die Werte vom letzten Mal zu übernehmen." : `Als Nächstes wäre ${G.PLANS[next].name} dran.`),
    h("p#clock.note", { "aria-live": "polite" }),
    ...G.exercises(db.h.gym, plan).map(exercise),
    plan !== "home" && h("div.addex", {}, name, h("button.btn.quiet", { type: "button", onclick: add }, "Hinzufügen")),
    bests.length > 0 && h("section.card.bests", {}, h("h2", {}, "Deine Bestwerte"), h("dl.rules", {}, bests.map(([e, b]) => h("div", {}, h("dt", {}, `${e.name}, ${fmtDate(b.date, { day: "numeric", month: "short" })}`), h("dd", {}, G.show(e, b)))))),
  ];
}
