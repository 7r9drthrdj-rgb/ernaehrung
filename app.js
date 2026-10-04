import * as C from "./calc.js";
import * as S from "./store.js";

// ── Zustand ───────────────────────────────────────────────
const loaded = S.load();
let state = loaded.state;
const ui = {
  tab: state.profile ? "heute" : "ziel",
  day: C.dateKey(),
  followToday: true,      // folgt "Heute" über Mitternacht, solange man nicht zurückblättert
  loadError: loaded.error,
  saveFailed: false,
  persisted: null,
  toast: null,
};

function commit() {
  ui.saveFailed = !S.save(state);
  render();
}

// ── Helfer ────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (x, d = 0) => Number(x || 0).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (a, b) => (b > 0 ? Math.min(100, Math.max(0, (a / b) * 100)) : 0);
const targets = () => (state.profile ? C.computeTargets(state.profile) : null);
const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches;
const today = () => C.dateKey();

function dayTitle(key) {
  const d = C.daysBetween(today(), key);
  if (d === 0) return "Heute";
  if (d === -1) return "Gestern";
  if (d === 1) return "Morgen";
  const [y, m, dd] = key.split("-").map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
}

function numField(id, label, value, opts = {}) {
  return `<div><label for="${id}">${label}</label><input id="${id}" inputmode="decimal" autocomplete="off" value="${value ?? ""}" placeholder="${opts.ph ?? ""}"></div>`;
}
const readNum = (id) => C.parseNum($("#" + id)?.value ?? "");

// ── Einträge ──────────────────────────────────────────────
function entryValues(e) {
  if (e.unit === "fix") return e.base;
  const factor = e.unit === "g" ? e.amount / 100 : e.amount;
  return C.scaleNutrients(e.base, factor);
}
function amountLabel(e) {
  if (e.unit === "g") return `${fmt(e.amount)} g`;
  if (e.unit === "portion") return e.amount === 1 ? "1 Portion" : `${fmt(e.amount, e.amount % 1 ? 1 : 0)} Portionen`;
  return "Schnelleintrag";
}
function addEntry(partial) {
  const e = { id: S.uid(), date: ui.day, createdAt: new Date().toISOString(), ...partial };
  Object.assign(e, entryValues(e));
  state.entries.push(e);
  commit();
  return e;
}
function updateEntry(e, changes) {
  Object.assign(e, changes);
  Object.assign(e, entryValues(e));
  commit();
}
function removeEntry(id) {
  state.entries = state.entries.filter((e) => e.id !== id);
  commit();
}

// ── Toast ─────────────────────────────────────────────────
let toastTimer;
function toast(text, actionLabel, action) {
  ui.toast = { text, actionLabel, action };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { ui.toast = null; renderToast(); }, 5000);
  renderToast();
}
function renderToast() {
  let el = $("#toast");
  if (!ui.toast) { el?.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; document.body.append(el); }
  el.innerHTML = `<span>${esc(ui.toast.text)}</span>${ui.toast.actionLabel ? `<button id="toastAct">${esc(ui.toast.actionLabel)}</button>` : ""}`;
  $("#toastAct")?.addEventListener("click", () => { const a = ui.toast.action; ui.toast = null; renderToast(); a(); });
}

// ── Sheet (Bottom-Dialog) ────────────────────────────────
function openSheet(html, bind) {
  const layer = $("#layer");
  layer.innerHTML = `<div class="overlay" id="ov"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  $("#ov").addEventListener("click", (ev) => { if (ev.target.id === "ov") closeSheet(); });
  bind?.(layer);
  layer.querySelector("input")?.focus({ preventScroll: true });
}
function closeSheet() { $("#layer").innerHTML = ""; }

// ── Rendering ─────────────────────────────────────────────
function render() {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === ui.tab));
  const app = $("#app");
  app.innerHTML = globalNotes() + ({ heute: viewHeute, vorlagen: viewVorlagen, ziel: viewZiel, daten: viewDaten }[ui.tab])();
  bindView();
}

function globalNotes() {
  let h = "";
  if (ui.loadError) h += `<div class="note bad">${esc(ui.loadError)}</div>`;
  if (ui.saveFailed) h += `<div class="note bad"><b>Speichern fehlgeschlagen.</b> Bitte sofort unter „Daten“ ein Backup machen.</div>`;
  return h;
}

// ── HEUTE ────────────────────────────────────────────────
function viewHeute() {
  const T = targets();
  const entries = state.entries.filter((e) => e.date === ui.day).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const tot = C.sumNutrients(entries);
  const fasting = !!state.days[ui.day]?.fasting;
  const isPast = C.daysBetween(ui.day, today()) > 0;

  let h = `
  <div class="daynav">
    <button data-act="prevDay" aria-label="Vorheriger Tag">‹</button>
    <div class="title"><div style="font-weight:700">${dayTitle(ui.day)}</div>
      <button class="chip ${fasting ? "on" : ""}" data-act="toggleFast" style="margin-top:6px">${fasting ? "☾ Fastentag" : "☾ Fastentag?"}</button></div>
    <button data-act="nextDay" aria-label="Nächster Tag" ${ui.day >= today() ? "disabled style='opacity:.3'" : ""}>›</button>
  </div>`;

  // Backup-Erinnerung
  const since = state.lastBackupAt ? C.daysBetween(C.dateKey(new Date(state.lastBackupAt)), today()) : null;
  if (state.entries.length >= 5 && (since === null || since >= 7)) {
    h += `<div class="note warn">${since === null ? "Noch kein Backup." : `Letztes Backup vor ${since} Tagen.`} Deine Daten liegen nur auf diesem Gerät. <button class="link" data-act="goto" data-arg="daten">Jetzt sichern</button></div>`;
  }

  if (!T || !T.ok) {
    h += `<div class="card"><b>Noch kein Ziel festgelegt.</b><p class="sub small">Trag einmal deine Daten ein, dann rechnet die App dein Tagesziel aus.</p><button class="btn" data-act="goto" data-arg="ziel">Ziel festlegen</button></div>`;
  } else {
    const rest = T.kcal - tot.kcal;
    h += `<div class="card">
      <div class="row between">
        <div><div class="small muted">${fasting ? "Fastentag · Suhoor + Iftar" : "Noch übrig"}</div>
          <div class="big num" style="color:${rest >= 0 ? "var(--kcal)" : "var(--warn)"}">${fmt(Math.abs(rest))}<span style="font-size:15px;font-weight:600"> kcal${rest < 0 ? " drüber" : ""}</span></div></div>
        <div class="small sub num" style="text-align:right">${fmt(tot.kcal)} / ${fmt(T.kcal)}<br>gegessen / Ziel</div>
      </div>
      <div class="bar"><i style="width:${pct(tot.kcal, T.kcal)}%;background:var(--kcal)"></i></div>
      <div class="macros">
        ${macroBar("Protein", tot.protein, T.protein, "--protein")}
        ${macroBar("Fett", tot.fat, T.fat, "--fat")}
        ${macroBar("KH", tot.carbs, T.carbs, "--carbs")}
      </div>
    </div>`;
    // Schutzplanke: neutraler Hinweis nur für abgeschlossene Nicht-Fastentage
    if (isPast && !fasting && entries.length && tot.kcal < T.floor - 200) {
      h += `<div class="note info">An diesem Tag lagst du deutlich unter deiner Untergrenze (${fmt(T.floor)} kcal). Einzelne Tage sind kein Problem — passiert das öfter, ist das Ziel zu streng und sollte angehoben werden.</div>`;
    }
  }

  // Vorlagen
  const doneIds = new Set(entries.filter((e) => e.source === "template").map((e) => e.refId));
  h += `<h2>Mahlzeiten · 1× tippen</h2><div class="tiles">`;
  for (const t of state.templates) {
    h += `<button class="tile ${doneIds.has(t.id) ? "done" : ""}" data-act="logTpl" data-arg="${esc(t.id)}"><b>${esc(t.name)}</b><span class="tiny muted num">${fmt(t.kcal)} kcal · ${fmt(t.protein)} g P</span></button>`;
  }
  h += `</div>
  <div class="btns" style="margin-top:10px">
    <button class="btn sec" data-act="addFood">+ Lebensmittel</button>
    <button class="btn sec" data-act="quickAdd">+ Schnelleintrag</button>
  </div>`;

  // Einträge
  h += `<h2>Eingetragen ${entries.length ? `(${entries.length})` : ""}</h2>`;
  if (!entries.length) {
    h += `<p class="muted small">${fasting ? "Am Fastentag reichen Suhoor und Iftar." : "Noch nichts eingetragen."}</p>`;
  } else {
    h += `<div class="card" style="padding:2px 16px">`;
    for (const e of entries) {
      h += `<button class="entry" data-act="editEntry" data-arg="${esc(e.id)}">
        <div><div class="n">${esc(e.name)}</div><div class="tiny muted">${amountLabel(e)}</div></div>
        <div class="num" style="text-align:right"><b>${fmt(e.kcal)}</b> <span class="tiny muted">kcal</span><div class="tiny muted">${fmt(e.protein)} g P</div></div>
      </button>`;
    }
    h += `</div>`;
  }
  return h;
}

function macroBar(label, val, target, color) {
  return `<div><div class="row between tiny"><span class="sub">${label}</span><span class="num">${fmt(val)}/${fmt(target)} g</span></div>
    <div class="bar"><i style="width:${pct(val, target)}%;background:var(${color})"></i></div></div>`;
}

function logTemplate(id) {
  const t = state.templates.find((x) => x.id === id);
  if (!t) return;
  const e = addEntry({ name: t.name, source: "template", refId: t.id, unit: "portion", amount: 1, base: { kcal: t.kcal, protein: t.protein, fat: t.fat, carbs: t.carbs } });
  toast(`${t.name.split(" (")[0]} eingetragen`, "Rückgängig", () => removeEntry(e.id));
}

function sheetEditEntry(id) {
  const e = state.entries.find((x) => x.id === id);
  if (!e) return;
  let body = "";
  if (e.unit === "portion") {
    const opts = [0.5, 1, 1.5, 2];
    body = `<label>Menge (Portionen)</label><div class="stepper">${opts.map((o) => `<button data-p="${o}" class="${e.amount === o ? "on" : ""}">${fmt(o, o % 1 ? 1 : 0)}</button>`).join("")}</div>
      ${numField("amt", "oder genau", fmt(e.amount, 2).replace(/,?0+$/, ""))}`;
  } else if (e.unit === "g") {
    body = numField("amt", "Menge in Gramm", e.amount);
  } else {
    body = `<div class="grid2">${numField("qk", "kcal", e.base.kcal)}${numField("qp", "Protein (g)", e.base.protein)}${numField("qf", "Fett (g)", e.base.fat)}${numField("qc", "Kohlenhydrate (g)", e.base.carbs)}</div>`;
  }
  openSheet(`<h3>${esc(e.name)}</h3><p class="small muted">${dayTitle(e.date)}</p>${body}
    <p id="err" class="small" style="color:var(--bad)"></p>
    <div class="btns"><button class="btn danger" id="del">Löschen</button><button class="btn" id="ok">Speichern</button></div>`, (L) => {
    L.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { $("#amt").value = b.dataset.p.replace(".", ","); L.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("on", x === b)); }));
    $("#del").addEventListener("click", () => { closeSheet(); removeEntry(e.id); toast("Gelöscht", "Rückgängig", () => { state.entries.push(e); commit(); }); });
    $("#ok").addEventListener("click", () => {
      if (e.unit === "fix") {
        const v = { kcal: readNum("qk"), protein: readNum("qp") || 0, fat: readNum("qf") || 0, carbs: readNum("qc") || 0 };
        if (!(v.kcal > 0 && v.kcal <= 5000)) return ($("#err").textContent = "kcal zwischen 1 und 5000 eingeben.");
        closeSheet(); updateEntry(e, { base: v });
      } else {
        const a = readNum("amt");
        const max = e.unit === "g" ? 5000 : 10;
        if (!(a > 0 && a <= max)) return ($("#err").textContent = `Bitte eine Zahl über 0 und bis ${max} eingeben.`);
        closeSheet(); updateEntry(e, { amount: a });
      }
    });
  });
}

function sheetAddFood(preselectId) {
  const foods = [...state.foods].sort((a, b) => a.name.localeCompare(b.name, "de"));
  let selected = foods.find((f) => f.id === preselectId) || null;
  const listHtml = (q) => {
    const ql = q.trim().toLowerCase();
    const hits = foods.filter((f) => !ql || f.name.toLowerCase().includes(ql));
    if (!foods.length) return `<p class="small muted">Noch keine eigenen Lebensmittel. Die Datenbank-Suche kommt in Phase 2.</p>`;
    if (!hits.length) return `<p class="small muted">Nichts gefunden.</p>`;
    return hits.map((f) => `<button class="list-item ${selected?.id === f.id ? "sel" : ""}" data-f="${esc(f.id)}"><span>${esc(f.name)}</span><span class="tiny muted num">${fmt(f.kcal)} kcal/100 g</span></button>`).join("");
  };
  openSheet(`<h3>Lebensmittel eintragen</h3>
    <input id="q" placeholder="Suchen …" autocomplete="off">
    <div id="fl" style="max-height:38vh;overflow:auto;margin:8px 0">${listHtml("")}</div>
    <div id="amtBox"></div>
    <button class="btn sec" id="newFood" style="margin-top:8px">+ Neues Lebensmittel anlegen</button>`, (L) => {
    const drawAmt = () => {
      const box = $("#amtBox");
      if (!selected) { box.innerHTML = ""; return; }
      box.innerHTML = `${numField("g", `Menge in Gramm — ${esc(selected.name)}`, selected.portionG || 100)}
        <p id="prev" class="small sub num"></p><p id="err" class="small" style="color:var(--bad)"></p>
        <button class="btn" id="ok">Eintragen</button>`;
      const upd = () => {
        const g = readNum("g");
        $("#prev").textContent = g > 0 ? (() => { const v = C.scaleNutrients(selected, g / 100); return `${fmt(v.kcal)} kcal · ${fmt(v.protein, 1)} g Protein · ${fmt(v.fat, 1)} g Fett · ${fmt(v.carbs, 1)} g KH`; })() : "";
      };
      $("#g").addEventListener("input", upd); upd();
      $("#ok").addEventListener("click", () => {
        const g = readNum("g");
        if (!(g > 0 && g <= 5000)) return ($("#err").textContent = "Gramm zwischen 1 und 5000 eingeben.");
        closeSheet();
        const e = addEntry({ name: selected.name, source: "food", refId: selected.id, unit: "g", amount: g, base: { kcal: selected.kcal, protein: selected.protein, fat: selected.fat, carbs: selected.carbs } });
        toast(`${selected.name} eingetragen`, "Rückgängig", () => removeEntry(e.id));
      });
    };
    const bindList = () => L.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
      selected = foods.find((f) => f.id === b.dataset.f); $("#fl").innerHTML = listHtml($("#q").value); bindList(); drawAmt();
    }));
    $("#q").addEventListener("input", (ev) => { $("#fl").innerHTML = listHtml(ev.target.value); bindList(); });
    $("#newFood").addEventListener("click", () => sheetFood(null, (f) => sheetAddFood(f.id)));
    bindList(); drawAmt();
  });
}

function sheetQuickAdd() {
  openSheet(`<h3>Schnelleintrag</h3>
    <p class="small sub">Für alles ohne genaue Werte, z. B. Essen bei der Familie. Lieber grob schätzen als den Tag auslassen.</p>
    <label for="qn">Bezeichnung (optional)</label><input id="qn" placeholder="z. B. Jollof bei Familie">
    <div class="grid2">${numField("qk", "kcal *", "", { ph: "z. B. 800" })}${numField("qp", "Protein (g)", "", { ph: "optional" })}${numField("qf", "Fett (g)", "", { ph: "optional" })}${numField("qc", "KH (g)", "", { ph: "optional" })}</div>
    <p id="err" class="small" style="color:var(--bad)"></p>
    <button class="btn" id="ok">Eintragen</button>`, () => {
    $("#ok").addEventListener("click", () => {
      const opt = (id) => { const raw = $("#" + id).value.trim(); if (!raw) return 0; return readNum(id); };
      const v = { kcal: readNum("qk"), protein: opt("qp"), fat: opt("qf"), carbs: opt("qc") };
      if (!(v.kcal > 0 && v.kcal <= 5000)) return ($("#err").textContent = "kcal zwischen 1 und 5000 eingeben.");
      if ([v.protein, v.fat, v.carbs].some((x) => Number.isNaN(x) || x > 1000)) return ($("#err").textContent = "Makros: Zahl zwischen 0 und 1000 oder leer lassen.");
      const name = $("#qn").value.trim() || "Schnelleintrag"; // vor closeSheet lesen
      closeSheet();
      const e = addEntry({ name: name.slice(0, 80), source: "quick", unit: "fix", amount: 1, base: v });
      toast("Eingetragen", "Rückgängig", () => removeEntry(e.id));
    });
  });
}

// ── VORLAGEN ─────────────────────────────────────────────
function viewVorlagen() {
  let h = `<h1>Vorlagen & Lebensmittel</h1>
  <h2>Mahlzeiten-Vorlagen (pro Portion)</h2><div class="card" style="padding:2px 16px">`;
  if (!state.templates.length) h += `<p class="small muted">Keine Vorlagen.</p>`;
  for (const t of state.templates) {
    h += `<button class="list-item" data-act="editTpl" data-arg="${esc(t.id)}"><span>${esc(t.name)}${t.items ? ' <span class="tiny muted">· Rezept</span>' : ""}</span><span class="tiny muted num">${fmt(t.kcal)} kcal · ${fmt(t.protein)} P</span></button>`;
  }
  h += `</div><div class="btns"><button class="btn sec" data-act="newTpl">+ Werte eingeben</button><button class="btn sec" data-act="newRecipe">+ Rezept bauen</button></div>`;
  const missing = S.DEFAULT_TEMPLATES.filter((d) => !state.templates.some((t) => t.id === d.id));
  if (missing.length) h += `<button class="btn sec" data-act="restoreTpl" style="margin-top:8px">Mealplan-Vorlagen wiederherstellen (${missing.length})</button>`;

  h += `<h2>Eigene Lebensmittel (pro 100 g)</h2><div class="card" style="padding:2px 16px">`;
  if (!state.foods.length) h += `<p class="small muted">Noch keine. Leg z. B. deinen Hummus, die Tortillas oder Energy Balls an.</p>`;
  for (const f of [...state.foods].sort((a, b) => a.name.localeCompare(b.name, "de"))) {
    h += `<button class="list-item" data-act="editFood" data-arg="${esc(f.id)}"><span>${esc(f.name)}</span><span class="tiny muted num">${fmt(f.kcal)} kcal · ${fmt(f.protein, 1)} P</span></button>`;
  }
  h += `</div><button class="btn sec" data-act="newFood">+ Lebensmittel anlegen</button>`;
  return h;
}

function nutrientInputs(prefix, v = {}) {
  return `<div class="grid2">${numField(prefix + "k", "kcal", v.kcal)}${numField(prefix + "p", "Protein (g)", v.protein)}${numField(prefix + "f", "Fett (g)", v.fat)}${numField(prefix + "c", "Kohlenhydrate (g)", v.carbs)}</div>`;
}
function readNutrients(prefix) {
  return { kcal: readNum(prefix + "k"), protein: readNum(prefix + "p"), fat: readNum(prefix + "f"), carbs: readNum(prefix + "c") };
}
function checkNutrients(v, maxKcal) {
  if (Object.values(v).some((x) => Number.isNaN(x))) return "Bitte alle vier Werte als Zahl eingeben (0 ist erlaubt).";
  if (v.kcal > maxKcal) return `kcal über ${maxKcal} — Tippfehler?`;
  if (v.protein + v.fat + v.carbs > (maxKcal === 900 ? 105 : 1000)) return maxKcal === 900 ? "Makros zusammen über 100 g pro 100 g — Tippfehler?" : "Makros zusammen zu hoch.";
  return null;
}

function sheetFood(id, after) {
  const f = state.foods.find((x) => x.id === id);
  openSheet(`<h3>${f ? "Lebensmittel bearbeiten" : "Neues Lebensmittel"}</h3>
    <label for="fn">Name</label><input id="fn" value="${esc(f?.name)}" placeholder="z. B. Hummus (hausgemacht)">
    <p class="small muted" style="margin:10px 0 0">Nährwerte pro 100 g</p>${nutrientInputs("n", f)}
    ${numField("fg", "Übliche Portion (g)", f?.portionG ?? 100)}
    <p id="warn" class="small" style="color:var(--warn)"></p><p id="err" class="small" style="color:var(--bad)"></p>
    <div class="btns">${f ? `<button class="btn danger" id="del">Löschen</button>` : `<button class="btn sec" id="cancel">Abbrechen</button>`}<button class="btn" id="ok">Speichern</button></div>`, () => {
    $("#cancel")?.addEventListener("click", closeSheet);
    $("#del")?.addEventListener("click", () => {
      if (!confirm(`„${f.name}“ löschen? Bereits eingetragene Mahlzeiten bleiben unverändert.`)) return;
      state.foods = state.foods.filter((x) => x.id !== f.id); closeSheet(); commit();
    });
    let warned = false;
    $("#ok").addEventListener("click", () => {
      const name = $("#fn").value.trim();
      const v = readNutrients("n");
      const portionG = readNum("fg");
      if (!name) return ($("#err").textContent = "Name fehlt.");
      const err = checkNutrients(v, 900);
      if (err) return ($("#err").textContent = err);
      if (!(portionG > 0 && portionG <= 2000)) return ($("#err").textContent = "Portion zwischen 1 und 2000 g.");
      if (C.macroKcalMismatch(v) && !warned) {
        warned = true;
        $("#warn").textContent = `Hinweis: Aus den Makros ergeben sich ca. ${fmt(v.protein * 4 + v.carbs * 4 + v.fat * 9)} kcal statt ${fmt(v.kcal)}. Nochmal prüfen — erneut „Speichern“ übernimmt trotzdem.`;
        return;
      }
      const data = { name: name.slice(0, 80), ...v, portionG };
      let saved;
      if (f) { Object.assign(f, data); saved = f; } else { saved = { id: S.uid(), ...data }; state.foods.push(saved); }
      closeSheet(); commit(); after?.(saved);
    });
  });
}

function sheetTemplate(id) {
  const t = state.templates.find((x) => x.id === id);
  if (t?.items) return sheetRecipe(id);
  openSheet(`<h3>${t ? "Vorlage bearbeiten" : "Neue Vorlage"}</h3>
    <label for="tn">Name</label><input id="tn" value="${esc(t?.name)}" placeholder="z. B. Overnight Oats">
    <p class="small muted" style="margin:10px 0 0">Nährwerte pro Portion</p>${nutrientInputs("n", t)}
    <p id="err" class="small" style="color:var(--bad)"></p>
    <div class="btns">${t ? `<button class="btn danger" id="del">Löschen</button>` : `<button class="btn sec" id="cancel">Abbrechen</button>`}<button class="btn" id="ok">Speichern</button></div>`, () => {
    $("#cancel")?.addEventListener("click", closeSheet);
    $("#del")?.addEventListener("click", () => {
      if (!confirm(`Vorlage „${t.name}“ löschen? Eingetragene Mahlzeiten bleiben.`)) return;
      state.templates = state.templates.filter((x) => x.id !== t.id); closeSheet(); commit();
    });
    $("#ok").addEventListener("click", () => {
      const name = $("#tn").value.trim();
      const v = readNutrients("n");
      if (!name) return ($("#err").textContent = "Name fehlt.");
      const err = checkNutrients(v, 3000);
      if (err) return ($("#err").textContent = err);
      if (t) Object.assign(t, { name: name.slice(0, 80), ...v }); else state.templates.push({ id: S.uid(), name: name.slice(0, 80), ...v });
      closeSheet(); commit();
    });
  });
}

function sheetRecipe(id) {
  const t = state.templates.find((x) => x.id === id);
  const items = t?.items ? t.items.map((i) => ({ ...i })) : [];
  let servings = t?.servings || 1;
  const foodById = (fid) => state.foods.find((f) => f.id === fid);
  if (!state.foods.length) {
    openSheet(`<h3>Rezept bauen</h3><p class="sub small">Ein Rezept setzt sich aus deinen eigenen Lebensmitteln zusammen. Leg zuerst die Zutaten an.</p><button class="btn" id="go">Lebensmittel anlegen</button>`, () => $("#go").addEventListener("click", () => sheetFood(null, () => sheetRecipe(id))));
    return;
  }
  const totals = () => C.sumNutrients(items.map((i) => { const f = foodById(i.foodId); return f ? C.scaleNutrients(f, i.grams / 100) : {}; }));
  openSheet(`<h3>${t ? "Rezept bearbeiten" : "Rezept bauen"}</h3>
    <label for="rn">Name</label><input id="rn" value="${esc(t?.name)}" placeholder="z. B. Hummus-Wrap">
    <div id="items"></div>
    <div class="grid2" style="align-items:end"><div><label for="rf">Zutat</label><select id="rf">${state.foods.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("")}</select></div>${numField("rg", "Gramm", "")}</div>
    <button class="btn sec" id="addI" style="margin-top:8px">+ Zutat hinzufügen</button>
    ${numField("rs", "Ergibt Portionen", servings)}
    <p id="sum" class="small sub num"></p><p id="err" class="small" style="color:var(--bad)"></p>
    <div class="btns">${t ? `<button class="btn danger" id="del">Löschen</button>` : `<button class="btn sec" id="cancel">Abbrechen</button>`}<button class="btn" id="ok">Speichern</button></div>`, () => {
    const draw = () => {
      $("#items").innerHTML = items.length ? `<div style="margin-top:10px">${items.map((i, k) => `<div class="list-item"><span>${esc(foodById(i.foodId)?.name ?? "(gelöscht)")} · ${fmt(i.grams)} g</span><button data-rm="${k}" class="muted" aria-label="Entfernen">✕</button></div>`).join("")}</div>` : `<p class="small muted">Noch keine Zutaten.</p>`;
      $("#items").querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { items.splice(+b.dataset.rm, 1); draw(); }));
      const s = readNum("rs") > 0 ? readNum("rs") : 1;
      const tot = totals();
      $("#sum").textContent = items.length ? `Gesamt ${fmt(tot.kcal)} kcal · pro Portion ${fmt(tot.kcal / s)} kcal, ${fmt(tot.protein / s, 1)} g P, ${fmt(tot.fat / s, 1)} g F, ${fmt(tot.carbs / s, 1)} g KH` : "";
    };
    $("#addI").addEventListener("click", () => {
      const g = readNum("rg");
      if (!(g > 0 && g <= 5000)) return ($("#err").textContent = "Gramm zwischen 1 und 5000.");
      $("#err").textContent = ""; items.push({ foodId: $("#rf").value, grams: g }); $("#rg").value = ""; draw();
    });
    $("#rs").addEventListener("input", draw);
    $("#cancel")?.addEventListener("click", closeSheet);
    $("#del")?.addEventListener("click", () => {
      if (!confirm(`Rezept „${t.name}“ löschen?`)) return;
      state.templates = state.templates.filter((x) => x.id !== t.id); closeSheet(); commit();
    });
    $("#ok").addEventListener("click", () => {
      const name = $("#rn").value.trim();
      servings = readNum("rs");
      if (!name) return ($("#err").textContent = "Name fehlt.");
      if (!items.length) return ($("#err").textContent = "Mindestens eine Zutat.");
      if (!(servings > 0 && servings <= 50)) return ($("#err").textContent = "Portionen zwischen 1 und 50.");
      const tot = totals();
      const r1 = (x) => Math.round((x / servings) * 10) / 10;
      const data = { name: name.slice(0, 80), items, servings, kcal: r1(tot.kcal), protein: r1(tot.protein), fat: r1(tot.fat), carbs: r1(tot.carbs) };
      if (t) Object.assign(t, data); else state.templates.push({ id: S.uid(), ...data });
      closeSheet(); commit();
    });
    draw();
  });
}

// ── ZIEL ─────────────────────────────────────────────────
function viewZiel() {
  const p = state.profile || { sex: "m", pal: 1.5, ratePct: 0.5, proteinPerKg: 2.0, sportBonus: false };
  const T = state.profile ? C.computeTargets(state.profile) : null;
  const sel = (id, opts, cur) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const w = p.weightKg || 0;
  const rates = [0.25, 0.5, 0.75, 1.0].map((r) => [r, `${fmt(r, 2)} % pro Woche${w ? ` (≈ ${fmt(Math.min((w * r) / 100, C.MAX_KG_PER_WEEK), 2)} kg)` : ""}${r === 0.5 ? " · empfohlen" : ""}`]);

  let h = `<h1>Ziel</h1>
  <div class="note warn small">Diese App ersetzt keine ärztliche Beratung oder Ernährungsberatung. Die Formeln liefern Schätzwerte, die im Einzelfall um ±10 % und mehr danebenliegen können.</div>`;

  if (T?.ok) h += resultCard(T);

  h += `<h2>Deine Daten</h2><div class="card">
    <div class="grid2">
      <div><label for="sx">Geschlecht (für die Formel)</label>${sel("sx", [["m", "männlich"], ["w", "weiblich"]], p.sex)}</div>
      ${numField("ag", "Alter", p.age)}
      ${numField("hc", "Größe (cm)", p.heightCm)}
      ${numField("wk", "Gewicht (kg)", p.weightKg ? String(p.weightKg).replace(".", ",") : "")}
    </div>
    <label for="pal">Alltagsaktivität (PAL nach DGE)</label>${sel("pal", C.PAL_OPTIONS.map((o) => [o.value, o.label]), p.pal)}
    <label class="row" style="margin-top:12px;color:var(--text);font-size:14px"><input type="checkbox" id="sb" style="width:auto" ${p.sportBonus ? "checked" : ""}> Sport 30–60 Min, 4–5× pro Woche (+0,3)</label>
    <p class="tiny muted" style="margin:4px 0 0">Nur anhaken in Wochen, in denen du wirklich 4–5× trainierst. Bei 3× pro Woche weglassen.</p>
    <label for="rt">Abnehmtempo</label>${sel("rt", rates, p.ratePct)}
    <label for="pk">Protein</label>${sel("pk", [1.6, 1.8, 2.0, 2.2].map((v) => [v, `${fmt(v, 1)} g pro kg Körpergewicht${v === 2.0 ? " · Standard im Defizit" : ""}`]), p.proteinPerKg)}
    <p id="err" class="small" style="color:var(--bad)"></p>
    <button class="btn" data-act="saveProfile" style="margin-top:6px">${state.profile ? "Neu berechnen & speichern" : "Berechnen & speichern"}</button>
  </div>

  <h2>Vergleichswerte vom Coach (optional)</h2><div class="card">
    <p class="small sub" style="margin-top:0">Werden nur daneben angezeigt, nicht verrechnet.</p>
    ${nutrientInputs("co", state.coach || {})}
    <p id="cerr" class="small" style="color:var(--bad)"></p>
    <button class="btn sec" data-act="saveCoach">Vergleichswerte speichern</button>
  </div>

  <h2>Quellen</h2><ol class="small sub sources">
    <li>Grundumsatz: Mifflin-St Jeor (1990). Zuverlässigste Formel laut Frankenfield et al., J Am Diet Assoc 2005.</li>
    <li>Aktivität: DGE, PAL-Werte und +0,3 für Sport (FAQ Energiezufuhr).</li>
    <li>Tempo 0,5–1 % pro Woche: Helms, Aragon & Fitschen, JISSN 2014.</li>
    <li>Max. 0,9 kg pro Woche, Defizit max. 1000 kcal, Diät-Untergrenze Männer 1200 / Frauen 1000 kcal: NHLBI Clinical Guidelines 1998.</li>
    <li>Nie unter dem Grundumsatz: zusätzliche, bewusst vorsichtige Annahme dieser App, kein Leitlinienwert.</li>
    <li>Protein 1,6–2,2 g/kg: Morton et al., Br J Sports Med 2018.</li>
    <li>Fett 25 % der Kalorien: im Bereich 15–30 % nach Helms et al. 2014.</li>
    <li>7700 kcal pro kg: vereinfachte Faustregel.</li>
  </ol>`;
  return h;
}

function resultCard(T) {
  const p = state.profile;
  const step = (l, r) => `<div class="calc-step"><span class="sub">${l}</span><span class="num">${r}</span></div>`;
  const sexTerm = p.sex === "w" ? "− 161" : "+ 5";
  let h = `<div class="card">
    <div class="small muted">Dein Tagesziel</div>
    <div class="big num" style="color:var(--kcal)">${fmt(T.kcal)} <span style="font-size:15px">kcal</span></div>
    <div class="row small num" style="gap:14px;margin-top:8px">
      <span style="color:var(--protein)">${T.protein} g Protein</span><span style="color:var(--fat)">${T.fat} g Fett</span><span style="color:var(--carbs)">${T.carbs} g KH</span>
    </div>
    <h2 style="margin-top:16px">So gerechnet</h2>
    ${step(`Grundumsatz: 10×${fmt(p.weightKg, 1)} + 6,25×${p.heightCm} − 5×${p.age} ${sexTerm}`, `${fmt(T.bmr)} kcal`)}
    ${step(`× PAL ${fmt(T.pal, 1)} = Gesamtumsatz`, `${fmt(T.tdee)} kcal`)}
    ${step(`− Defizit (${fmt(T.kgWeekApplied, 2)} kg pro Woche)`, `${fmt(T.deficitApplied)} kcal`)}
    ${step("= Ziel (auf 10 aufgerundet)", `<b>${fmt(T.kcal)} kcal</b>`)}
    ${step("Untergrenze (nie darunter)", `${fmt(T.floor)} kcal`)}
    ${step(`Protein ${fmt(T.proteinPerKg, 1)} g × ${fmt(p.weightKg, 1)} kg`, `${T.protein} g`)}
    ${step("Fett 25 % ÷ 9 kcal/g", `${T.fat} g`)}
    ${step("Kohlenhydrate = Rest ÷ 4 kcal/g", `${T.carbs} g`)}
    ${T.notes.map((n) => `<div class="note warn small" style="margin:10px 0 0">${esc(n)}</div>`).join("")}`;
  if (state.coach && state.coach.kcal > 0) {
    const c = state.coach;
    const d = (a, b) => `${a - b > 0 ? "+" : ""}${fmt(a - b)}`;
    h += `<h2 style="margin-top:16px">Vergleich mit Coach</h2>
      <div class="grid4 small num" style="gap:6px 8px">
        <span class="muted"></span><span class="muted">App</span><span class="muted">Coach</span><span class="muted">Diff.</span>
        <span>kcal</span><span>${fmt(T.kcal)}</span><span>${fmt(c.kcal)}</span><span>${d(T.kcal, c.kcal)}</span>
        <span>Protein</span><span>${T.protein}</span><span>${fmt(c.protein)}</span><span>${d(T.protein, c.protein)}</span>
        <span>Fett</span><span>${T.fat}</span><span>${fmt(c.fat)}</span><span>${d(T.fat, c.fat)}</span>
        <span>KH</span><span>${T.carbs}</span><span>${fmt(c.carbs)}</span><span>${d(T.carbs, c.carbs)}</span>
      </div>`;
  }
  h += `<p class="tiny muted" style="margin-bottom:0">Der eigentliche Test ist dein Gewichtsverlauf über 2–3 Wochen. Ab Phase 2 passt die App das Ziel daran an.</p></div>`;
  return h;
}

function saveProfile() {
  const p = {
    sex: $("#sx").value, age: readNum("ag"), heightCm: readNum("hc"), weightKg: readNum("wk"),
    pal: parseFloat($("#pal").value), sportBonus: $("#sb").checked,
    ratePct: parseFloat($("#rt").value), proteinPerKg: parseFloat($("#pk").value),
  };
  const errs = C.validateProfile(p);
  if (errs.length) { $("#err").textContent = errs.join(" · "); return; }
  const first = !state.profile;
  state.profile = p;
  commit();
  requestPersist();
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast(first ? "Ziel gespeichert" : "Neu berechnet", first ? "Zu Heute" : null, () => { ui.tab = "heute"; render(); });
}

function saveCoach() {
  const raw = ["cok", "cop", "cof", "coc"].map((id) => $("#" + id).value.trim());
  if (raw.every((x) => !x)) { state.coach = null; commit(); toast("Vergleichswerte entfernt"); return; }
  const v = readNutrients("co");
  const err = checkNutrients(v, 6000);
  if (err) { $("#cerr").textContent = err; return; }
  state.coach = v; commit(); toast("Vergleichswerte gespeichert");
}

// ── DATEN ────────────────────────────────────────────────
function viewDaten() {
  const since = state.lastBackupAt ? C.daysBetween(C.dateKey(new Date(state.lastBackupAt)), today()) : null;
  let size = 0;
  try { size = (localStorage.getItem(S.STORAGE_KEY) || "").length; } catch {}
  let h = `<h1>Daten & Backup</h1>`;
  if (!isStandalone()) {
    h += `<div class="note warn"><b>Wichtig: Öffne die App über das Symbol auf dem Home-Bildschirm.</b><br>
      In Safari kann iOS die Daten nach 7 Tagen ohne Nutzung löschen, über das Home-Bildschirm-Symbol nicht.<br>
      So geht's: Teilen-Symbol <b>⬆︎</b> unten in Safari → <b>„Zum Home-Bildschirm“</b> → Hinzufügen. Danach nur noch darüber öffnen.<br>
      <span class="tiny">Achtung: Safari und Home-Bildschirm haben getrennte Speicher. Was du hier einträgst, siehst du dort nicht, dann einmal per Backup umziehen.</span></div>`;
  }
  h += `<div class="card">
    <div class="row between"><b>Dauerhafter Speicher</b><span class="small num" id="persist">${ui.persisted === null ? "…" : ui.persisted ? '<span style="color:var(--ok)">aktiv</span>' : '<span style="color:var(--warn)">nicht aktiv</span>'}</span></div>
    <p class="small sub">Schützt vor automatischem Löschen, wenn das iPhone voll ist.</p>
    ${ui.persisted ? "" : `<button class="btn sec" data-act="persist">Dauerhaften Speicher anfordern</button>`}
  </div>
  <div class="card">
    <div class="row between"><b>Backup</b><span class="small ${since === null || since >= 7 ? "" : "muted"}" style="${since === null || since >= 7 ? "color:var(--warn)" : ""}">${since === null ? "noch nie" : since === 0 ? "heute" : `vor ${since} Tagen`}</span></div>
    <p class="small sub">Speichert alles als Datei, am besten in „Dateien“ → iCloud Drive. Einmal pro Woche reicht. Am PC kannst du die Datei hier über „Backup laden“ ansehen.</p>
    <button class="btn" data-act="backup">Backup speichern</button>
    <label class="btn sec" style="display:block;text-align:center;margin-top:8px;color:var(--text);font-size:15px">Backup laden<input type="file" id="imp" accept="application/json,.json" style="display:none"></label>
  </div>
  <div class="card small sub">
    ${state.entries.length} Einträge · ${state.templates.length} Vorlagen · ${state.foods.length} Lebensmittel · ${fmt(size / 1024, 1)} KB
  </div>
  <p class="tiny muted">Alle Daten bleiben auf diesem Gerät. Es gibt keinen Server und kein Konto. Version: Phase 1.</p>`;
  return h;
}

async function requestPersist() {
  try {
    if (!navigator.storage?.persist) { ui.persisted = false; return; }
    ui.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { ui.persisted = false; }
  if (ui.tab === "daten") render();
}

async function doBackup() {
  const text = S.backupText(state);
  const name = `ernaehrung-backup-${today()}.json`;
  const file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    state.lastBackupAt = new Date().toISOString();
    commit();
    toast("Backup erstellt");
  } catch (err) {
    if (err?.name !== "AbortError") toast("Backup fehlgeschlagen: " + (err?.message || err));
  }
}

function doImport(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); } catch { toast("Datei ist kein gültiges Backup"); return; }
    const v = S.validateState(parsed);
    if (!v.ok) { alert("Import abgebrochen: " + v.problems.join("; ")); return; }
    const msg = `Backup laden?\n\nDas ERSETZT alle aktuellen Daten auf diesem Gerät (${state.entries.length} Einträge) durch das Backup (${v.state.entries.length} Einträge).` + (v.problems.length ? `\n\nHinweis: ${v.problems.join("; ")}` : "");
    if (!confirm(msg)) return;
    state = v.state;
    ui.loadError = null;
    commit();
    toast("Backup geladen");
  };
  reader.onerror = () => toast("Datei konnte nicht gelesen werden");
  reader.readAsText(file);
}

// ── Ereignisse ───────────────────────────────────────────
function bindView() {
  $("#imp")?.addEventListener("change", (ev) => { const f = ev.target.files?.[0]; if (f) doImport(f); ev.target.value = ""; });
}

document.addEventListener("click", (ev) => {
  const navBtn = ev.target.closest("nav button");
  if (navBtn) { ui.tab = navBtn.dataset.tab; if (ui.tab === "daten") requestPersistStatus(); render(); window.scrollTo(0, 0); return; }
  const el = ev.target.closest("[data-act]");
  if (!el || !$("#app").contains(el)) return;
  const arg = el.dataset.arg;
  switch (el.dataset.act) {
    case "prevDay": ui.day = C.addDays(ui.day, -1); ui.followToday = false; render(); break;
    case "nextDay": if (ui.day < today()) { ui.day = C.addDays(ui.day, 1); ui.followToday = ui.day === today(); render(); } break;
    case "toggleFast": {
      const d = state.days[ui.day] || {};
      d.fasting = !d.fasting;
      if (d.fasting) state.days[ui.day] = d; else delete state.days[ui.day];
      commit(); break;
    }
    case "goto": ui.tab = arg; render(); window.scrollTo(0, 0); break;
    case "logTpl": logTemplate(arg); break;
    case "editEntry": sheetEditEntry(arg); break;
    case "addFood": sheetAddFood(); break;
    case "quickAdd": sheetQuickAdd(); break;
    case "editTpl": sheetTemplate(arg); break;
    case "newTpl": sheetTemplate(null); break;
    case "newRecipe": sheetRecipe(null); break;
    case "restoreTpl":
      for (const d of S.DEFAULT_TEMPLATES) if (!state.templates.some((t) => t.id === d.id)) state.templates.push({ ...d });
      commit(); break;
    case "editFood": sheetFood(arg); break;
    case "newFood": sheetFood(null); break;
    case "saveProfile": saveProfile(); break;
    case "saveCoach": saveCoach(); break;
    case "persist": requestPersist(); break;
    case "backup": doBackup(); break;
  }
});

async function requestPersistStatus() {
  try { ui.persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false; } catch { ui.persisted = false; }
  if (ui.tab === "daten") render();
}

// Tageswechsel: App bleibt offen über Mitternacht → "Heute" springt mit
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (ui.followToday && ui.day !== today()) { ui.day = today(); render(); }
});

render();
if (ui.tab === "daten") requestPersistStatus();
