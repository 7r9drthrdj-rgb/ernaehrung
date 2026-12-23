import * as L from "./logic.js";
import { load, save, clean, empty, photos, shrink, b64, VERSION } from "./store.js";

const $ = (s) => document.querySelector(s);
// h("div.card", {onclick}, children...) builds elements. Text is always set as text, never as HTML.
function h(tag, props = {}, ...kids) {
  const [head, ...cls] = tag.split(".");
  const [t, id] = head.split("#");
  const e = document.createElement(t);
  if (id) e.id = id;
  if (cls.length) e.className = cls.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

const first = load();
let state = first.state;
let tab = "day", today = L.logicalToday(), cur = today, week = L.mondayOf(today);
let urls = [];

const TYPES = { normal: "Weekday", fast: "Fasting", family: "Family", exam: "Exam week" };
const LEVELS = { open: "Two small habits make the floor", floor: "Floor reached", normal: "Normal day", good: "Good day" };
const MOVE = {
  normal: ["Not yet", "10 min", "Gym session"], fast: ["Not yet", "10-min walk"],
  family: ["Not yet", "10 min"], exam: ["Not yet", "10 min", "Gym session"],
};
const fmt = (k, o) => L.toDate(k).toLocaleDateString("en-GB", o);

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500);
}
function set(field, value) {
  const d = (state.days[cur] ||= {});
  if (value === null || value === undefined) delete d[field]; else d[field] = value;
  if (L.dayType(cur, d) === "fast") d.fasting = true; else delete d.fasting;
  if (!save(state)) toast("Not saved: storage is full. Make a backup in More.");
}

/* ---------- Day ---------- */
function seg(label, hint, options, value, pick) {
  return h("div.habit", {},
    h("div.label", {}, label, h("small", {}, hint)),
    h("div.seg", { role: "group", "aria-label": label }, options.map(([v, text]) =>
      h("button", { type: "button", "aria-pressed": String(value === v), onclick: () => { pick(value === v ? null : v); render(); } }, text))));
}
function number(id, label, unit, field, lo, hi, step, mode) {
  const v = (state.days[cur] || {})[field];
  const inp = h("input", {
    id, inputmode: mode, autocomplete: "off", placeholder: "–", value: v ?? "",
    onchange: (e) => {
      const n = L.parseNum(e.target.value, lo, hi);
      if (Number.isNaN(n)) { toast(`${label}: enter a number from ${lo} to ${hi}.`); e.target.value = (state.days[cur] || {})[field] ?? ""; return; }
      set(field, n === null ? null : field === "steps" ? Math.round(n) : n);
      renderLevel();
    },
    onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); },
  });
  return h("label.num", { for: id }, h("span", {}, label), h("span.box", {}, inp, h("i", {}, unit)));
}
function renderLevel() {
  const d = state.days[cur] || {};
  const lv = L.level(cur, d), s = L.scores(cur, d);
  const el = $("#level");
  el.dataset.level = lv;
  el.replaceChildren(
    h("div.dots", { "aria-hidden": "true" }, [s.protein, s.move, s.bed].map((v) => h("i", { "data-v": String(v) }))),
    h("strong", {}, LEVELS[lv]));
}
function dayView() {
  const d = state.days[cur] || {}, type = L.dayType(cur, d);
  const late = cur === today && L.dateKey(new Date()) !== today;
  const moveVal = type === "fast" || type === "family" ? (d.move ? 1 : d.move) : d.move;
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Previous day", onclick: () => { cur = L.addDays(cur, -1); render(); } }, "‹"),
      h("h1", {}, cur === today ? "Today" : fmt(cur, { weekday: "long" }), h("small", {}, fmt(cur, { weekday: "short", day: "numeric", month: "long" }))),
      h("button.icon", { type: "button", "aria-label": "Next day", disabled: cur >= today, onclick: () => { cur = L.addDays(cur, 1); render(); } }, "›")),
    late && h("p.note", {}, "It is after midnight, so this still counts for yesterday."),
    h("div.types", { role: "group", "aria-label": "Day type" }, Object.entries(TYPES).map(([k, t]) =>
      h("button", { type: "button", "aria-pressed": String(k === type), onclick: () => { set("type", k); render(); } }, t))),
    h("div#level", { "aria-live": "polite" }),
    h("section.card", {},
      h("h2", {}, "Morning"),
      h("div.nums", {},
        number("weight", "Weight", "kg", "weight", 30, 300, 0.1, "decimal"),
        number("sleep", "Slept", "h", "sleep", 0, 24, 0.5, "decimal")),
      seg("Bedtime", "In bed by midnight last night", [[true, "Yes"], [false, "No"]], d.bed, (v) => set("bed", v))),
    h("section.card", {},
      h("h2", {}, "Evening"),
      seg("Protein", type === "family" ? "Protein first on the plate" : "Meals from the menu", [[0, "Not yet"], [1, "2 meals"], [2, "3 meals"]], d.protein, (v) => set("protein", v)),
      seg("Movement", type === "fast" ? "After iftar, no training" : "Walk, ladder or gym", MOVE[type].map((t, i) => [i, t]), moveVal, (v) => set("move", v)),
      type === "family" && h("label.check", {}, h("input", { type: "checkbox", checked: d.ladder ? true : null, onchange: (e) => { set("ladder", e.target.checked || null); renderLevel(); } }), "It was a ladder (pull-up, push-up or squat)"),
      h("div.nums.one", {}, number("steps", "Steps", "of 7,000", "steps", 0, 100000, 1, "numeric"))),
    h("section.card", {},
      h("h2", {}, "Meal photos"),
      h("div#strip.strip", {},
        h("label.add", {}, h("input#photo", { type: "file", accept: "image/*", multiple: true, onchange: addPhotos }), h("b", { "aria-hidden": "true" }, "+"), "Add photo"))),
  ];
}
async function addPhotos(e) {
  const day = cur, files = [...e.target.files];
  e.target.value = "";
  let ok = 0;
  for (const f of files) {
    try {
      const data = await shrink(f);
      await photos.add({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, date: day, at: new Date().toISOString(), data });
      ok++;
    } catch { toast("One photo could not be saved."); }
  }
  if (ok && tab === "day" && cur === day) { await showPhotos(); toast(ok === 1 ? "Photo saved." : `${ok} photos saved.`); }
}
function thumb(p, after) {
  const u = URL.createObjectURL(new Blob([p.data], { type: "image/jpeg" }));
  urls.push(u);
  const time = new Date(p.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return h("button.thumb", { type: "button", "aria-label": `Open meal photo, ${time}`, onclick: () => viewer(p, u, after) }, h("img", { src: u, alt: "" }), h("span", {}, time));
}
async function showPhotos() {
  const day = cur, strip = $("#strip");
  let list = [];
  try { list = await photos.onDay(day); } catch { return; }
  if (cur !== day || $("#strip") !== strip) return;
  strip.querySelectorAll(".thumb").forEach((n) => n.remove());
  strip.append(...list.sort((a, b) => a.at.localeCompare(b.at)).map((p) => thumb(p, showPhotos)));
}
function viewer(p, u, after) {
  const dlg = h("dialog.viewer", { onclose: () => dlg.remove() },
    h("img", { src: u, alt: `Meal on ${fmt(p.date, { day: "numeric", month: "long" })}` }),
    h("div.row", {},
      h("button.btn.quiet", { type: "button", onclick: async () => { if (confirm("Delete this photo?")) { await photos.remove(p.id); dlg.close(); after(); } } }, "Delete"),
      h("button.btn", { type: "button", onclick: () => dlg.close() }, "Close")));
  document.body.append(dlg); dlg.showModal();
}

/* ---------- Week ---------- */
const NS = "http://www.w3.org/2000/svg";
function s(tag, a, text) { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; }
function chart() {
  const t = L.weightTrend(state.days, week, 8), pts = t.map((p, i) => ({ ...p, i })).filter((p) => p.avg !== null);
  if (pts.length < 2) return h("p.note", {}, "The weight trend appears after two weeks of weigh-ins.");
  const lo = Math.min(...pts.map((p) => p.avg)) - 0.4, hi = Math.max(...pts.map((p) => p.avg)) + 0.4;
  const X = (i) => 20 + i * (280 / 7), Y = (v) => 24 + (1 - (v - lo) / (hi - lo)) * 76;
  const svg = s("svg", { viewBox: "0 0 320 128", role: "img", "aria-label": `Weekly average weight: ${pts.map((p) => p.avg.toFixed(1)).join(", ")} kg` });
  svg.append(s("polyline", { points: pts.map((p) => `${X(p.i)},${Y(p.avg)}`).join(" "), class: "line" }));
  pts.forEach((p, n) => {
    svg.append(s("circle", { cx: X(p.i), cy: Y(p.avg), r: 4.5, class: p.valid ? "pt" : "pt few" }));
    if (n === 0 || n === pts.length - 1) svg.append(s("text", { x: X(p.i), y: Y(p.avg) - 10, "text-anchor": "middle", class: "val" }, p.avg.toFixed(1)));
  });
  t.forEach((p, i) => { if (i % 2 === 1) svg.append(s("text", { x: X(i), y: 122, "text-anchor": "middle" }, fmt(p.monday, { day: "numeric", month: "short" }))); });
  return h("figure", {}, svg, h("figcaption", {}, "Average weight per week in kg. Hollow points have fewer than 4 weigh-ins."));
}
function weekView() {
  const st = L.weekStats(state.days, week), thisWeek = L.mondayOf(today), r = state.reviews[week] || {};
  const stat = (v, l) => h("div.stat", {}, h("b", {}, v), h("span", {}, l));
  const area = (f, label, ph) => h("label.field", {}, label, h("textarea", {
    rows: 2, maxlength: 500, placeholder: ph,
    onchange: (e) => { (state.reviews[week] ||= { worked: "", change: "" })[f] = e.target.value.trim(); toast(save(state) ? "Review saved." : "Not saved: storage is full."); },
  }, r[f] || ""));
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Previous week", onclick: () => { week = L.addDays(week, -7); render(); } }, "‹"),
      h("h1", {}, week === thisWeek ? "This week" : "Week", h("small", {}, `${fmt(week, { day: "numeric", month: "short" })} to ${fmt(L.addDays(week, 6), { day: "numeric", month: "short" })}`)),
      h("button.icon", { type: "button", "aria-label": "Next week", disabled: week >= thisWeek, onclick: () => { week = L.addDays(week, 7); render(); } }, "›")),
    h("section.card", {},
      h("div.days", {}, st.keys.map((k, i) => h("button", {
        type: "button", "data-level": st.levels[i], disabled: k > today, "aria-label": `${fmt(k, { weekday: "long" })}: ${k > today ? "to come" : L.hasEntry(state.days[k]) ? (st.levels[i] === "open" ? "logged" : LEVELS[st.levels[i]]) : "not logged"}`,
        onclick: () => { cur = k; tab = "day"; render(); },
      }, h("i"), fmt(k, { weekday: "narrow" })))),
      h("p.lead", {}, h("b", {}, `${st.floorDays} of 7`), " days reached the floor. Aim for 5."),
      h("div.stats", {},
        stat(st.weight === null ? "–" : `${st.weight.toFixed(1)} kg`, `average of ${st.weighIns} weigh-${st.weighIns === 1 ? "in" : "ins"}`),
        stat(st.sessions, "gym sessions"),
        stat(st.sleep === null ? "–" : `${st.sleep.toFixed(1)} h`, "average sleep"),
        stat(st.steps === null ? "–" : Math.round(st.steps).toLocaleString("en-GB"), "average steps"))),
    h("section.card", {}, h("h2", {}, "Weight"), chart(), h("p", {}, L.advice(state.days, week))),
    h("section.card", {},
      h("h2", {}, "Sunday review, 5 minutes"),
      area("worked", "What worked?", "One thing is enough"),
      area("change", "One change for next week", "Make something easier")),
    h("section.card", {}, h("h2", {}, "Photos this week"), h("div#strip.strip.grid", {})),
  ];
}
async function weekPhotos() {
  const w = week, box = $("#strip");
  let list = [];
  try { list = await photos.between(w, L.addDays(w, 6)); } catch { return; }
  if (week !== w || $("#strip") !== box) return;
  box.replaceChildren(...(list.length ? list.sort((a, b) => a.at.localeCompare(b.at)).map((p) => thumb(p, weekPhotos)) : [h("p.note", {}, "No photos this week.")]));
}

/* ---------- More ---------- */
const RULES = [
  ["I didn't cook", "Tuna plate or quark bowl"],
  ["I ate off plan", "Add 200 g quark, next meal as usual"],
  ["I can't face the gym", "10 minutes at the door bar"],
  ["60 minutes are up at the gym", "Leave, even with sets undone"],
  ["I missed two days", "The floor tomorrow, nothing more"],
  ["I forgot to log", "Leave the gap, log today"],
];
function moreView() {
  const last = state.lastBackupAt;
  return [
    h("header.nav", {}, h("h1", {}, "More")),
    h("section.card", {}, h("h2", {}, "The floor"),
      h("p", {}, "Any two of these make a successful day: protein at 2 meals, 10 minutes of movement, in bed by midnight."),
      h("dl.rules", {}, RULES.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b))))),
    h("section.card", {}, h("h2", {}, "Backup"),
      h("p", {}, "Your entries and photos exist only on this phone. Save a backup to Files every few weeks."),
      h("p.note", {}, last ? `Last backup: ${new Date(last).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : "No backup yet."),
      h("div.stack", {},
        h("button.btn", { type: "button", onclick: () => backup(true) }, "Save backup with photos"),
        h("button.btn.quiet", { type: "button", onclick: () => backup(false) }, "Save backup without photos"),
        h("label.btn.quiet", {}, "Restore a backup", h("input", { type: "file", accept: "application/json,.json", onchange: restore })))),
    h("section.card", {}, h("h2", {}, "Delete"),
      h("div.stack", {}, h("button.btn.danger", { type: "button", onclick: wipe }, "Delete all entries and photos"))),
    h("p.note.foot", {}, "General guidance, not medical advice. See a doctor about dizziness, chest pain, lasting exhaustion or a condition you already have."),
  ];
}
async function backup(withPhotos) {
  try {
    const list = withPhotos ? (await photos.all()).map((p) => ({ id: p.id, date: p.date, at: p.at, jpeg: b64.to(p.data) })) : [];
    const now = new Date().toISOString();
    const file = new File([JSON.stringify({ app: "habits", ...state, version: VERSION, lastBackupAt: now, photos: list })], `habits-${L.dateKey(new Date())}.json`, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const u = URL.createObjectURL(file), a = h("a", { href: u, download: file.name });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
    }
    state.lastBackupAt = now; save(state); render(); toast("Backup created.");
  } catch (e) { if (e.name !== "AbortError") toast("The backup did not work. Try it without photos."); }
}
async function restore(e) {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let raw, next, list;
  try {
    raw = JSON.parse(await f.text()); next = clean(raw);
    list = (Array.isArray(raw.photos) ? raw.photos : []).filter((p) => p && typeof p.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && typeof p.at === "string" && typeof p.jpeg === "string")
      .map((p) => ({ id: p.id, date: p.date, at: p.at, data: b64.from(p.jpeg) }));
  } catch { next = null; }
  if (!next) return toast("This is not a backup from this app. Nothing was changed.");
  if (!confirm(`Replace the entries on this phone with ${Object.keys(next.days).length} days from the backup? Photos are added, none are deleted.`)) return;
  try {
    for (const p of list) await photos.add(p);
    if (!save(next)) throw new Error("full");
    state = next; render(); toast("Backup restored.");
  } catch { toast("Not restored: storage is full."); }
}
async function wipe() {
  if (!confirm("Delete all entries and photos from this phone? This cannot be undone.")) return;
  state = empty(); save(state);
  try { await photos.clear(); } catch { /* no photos stored */ }
  render(); toast("Everything was deleted.");
}

/* ---------- Shell ---------- */
function render() {
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  $("main").replaceChildren(...(tab === "day" ? dayView() : tab === "week" ? weekView() : moreView()).filter(Boolean));
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false"));
  if (tab === "day") { renderLevel(); showPhotos(); }
  if (tab === "week") weekPhotos();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => {
  tab = b.dataset.tab;
  if (tab === "day") cur = today;
  if (tab === "week") week = L.mondayOf(today);
  render(); scrollTo(0, 0);
}));
// Opened again on a new day: jump to it.
document.addEventListener("visibilitychange", () => {
  const t = L.logicalToday();
  if (!document.hidden && t !== today) { today = t; cur = t; week = L.mondayOf(t); render(); }
});
render();
if (first.error) toast(first.error);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
