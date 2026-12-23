import * as L from "./logic.js";
import { load, save, clean, empty, photos, shrink, b64, VERSION } from "./store.js";
import * as G from "./gym.js";
import { MENU, PROMPT } from "./menu.js";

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
let urls = [], plan = null;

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
    h("section.card", {}, h("h2", {}, "Habits has moved"),
      h("p", {}, "Food, habits and gym are now in one app at 7r9drthrdj-rgb.github.io/ernaehrung. If you logged anything here: save a backup, open the new app, go to Mehr and tap Backup laden."),
      h("div.stack", {}, h("button.btn.quiet", { type: "button", onclick: () => backup(true) }, "Save backup with photos"))),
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
  return h("button.thumb", { type: "button", "aria-label": `Open meal photo, ${time}`, onclick: () => viewer(p, u, after) }, h("img", { src: u, alt: "" }), h("span", {}, p.kcal ? `${p.kcal} kcal` : time));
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
  const kcal = h("input", { inputmode: "numeric", autocomplete: "off", placeholder: "–", value: p.kcal ?? "" });
  const keep = async () => { try { await photos.add(p); after(); } catch { toast("Not saved: storage is full."); } };
  const pick = h("select", {}, h("option", { value: "" }, "Something else"), MENU.map(([name, k, g]) => h("option", { value: name, selected: p.meal === name }, `${name}, ${k} kcal, ${g} g`)));
  pick.addEventListener("change", () => {
    const m = MENU.find((x) => x[0] === pick.value);
    if (m) { p.meal = m[0]; p.kcal = m[1]; } else { delete p.meal; delete p.kcal; }
    kcal.value = p.kcal ?? ""; keep();
  });
  kcal.addEventListener("change", () => {
    const n = L.parseNum(kcal.value, 1, 5000);
    if (Number.isNaN(n)) { toast("Calories: enter a number from 1 to 5000."); kcal.value = p.kcal ?? ""; return; }
    if (n === null) delete p.kcal; else p.kcal = Math.round(n);
    delete p.meal; pick.value = ""; keep();
  });
  const file = new File([p.data], "meal.jpg", { type: "image/jpeg" });
  const canAsk = navigator.canShare && navigator.canShare({ files: [file] });
  // Copying the question too: some apps take only the picture from the share sheet.
  const ask = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(PROMPT).catch(() => {});
    navigator.share({ files: [file], text: PROMPT }).catch((e) => { if (e.name !== "AbortError") toast("Sharing did not work."); });
  };
  const dlg = h("dialog.viewer", { onclose: () => dlg.remove() },
    h("img", { src: u, alt: `Meal on ${fmt(p.date, { day: "numeric", month: "long" })}` }),
    h("label.field", {}, "What was it?", pick),
    h("label.field", {}, "Calories", h("span.box", {}, kcal, h("i", {}, "kcal, optional"))),
    canAsk && h("button.btn.quiet.ask", { type: "button", onclick: ask }, "Ask an AI app for an estimate"),
    h("div.row", {},
      h("button.btn.quiet", { type: "button", onclick: async () => { if (confirm("Delete this photo?")) { await photos.remove(p.id); dlg.close(); after(); } } }, "Delete"),
      h("button.btn", { type: "button", onclick: () => dlg.close() }, "Close")));
  document.body.append(dlg); dlg.showModal();
}

/* ---------- Gym ---------- */
function saveSet(e, i, value) {
  const day = (state.gym.log[cur] ||= {}), sets = ((day[plan] ||= {})[e.id] ||= []);
  while (sets.length < i) sets.push(null);
  sets[i] = value;
  if (!sets.some(Boolean)) delete day[plan][e.id];
  if (!Object.keys(day[plan]).length) delete day[plan];
  if (value) {
    const d = state.days[cur] || {};
    if (plan === "home") {
      if (!d.move) set("move", 1);
      if (L.dayType(cur, d) === "family") set("ladder", true);
    } else {
      set("move", 2);
      if (cur === today && !day.start) day.start = new Date().toISOString();
    }
  }
  if (!Object.keys(day).some((k) => k !== "start")) delete state.gym.log[cur];
  if (!save(state)) toast("Not saved: storage is full. Make a backup in More.");
}
function exercise(e) {
  const past = G.history(state.gym, plan, e.id, cur), last = past[0], record = G.best(e, past);
  const now = () => ((state.gym.log[cur] || {})[plan] || {})[e.id] || [];
  const first = now().find(Boolean);
  let step = e.steps ? (first ? first.load : last ? last.sets[0].load : 1) : null;
  const n = Math.max(e.sets, now().length), sets = h("div.sets"), pr = h("p.pr", { "aria-live": "polite" });
  const unit = () => (e.steps && e.steps[step - 1][2] ? "s" : "reps");
  const mark = () => {
    const top = G.best(e, [{ date: cur, sets: now().filter(Boolean) }]);
    pr.textContent = top && record && G.better(e, top, record) ? `New best: ${G.show(e, top)}` : "";
  };
  // Rows are built once and then only refreshed: redrawing would drop the field the finger is moving to.
  const rows = Array.from({ length: n }, (_, i) => {
    const field = (label, mode) => h("input", { "aria-label": `${e.name}, set ${i + 1}, ${label}`, inputmode: mode, autocomplete: "off" });
    const kg = e.steps ? null : field("weight", "decimal"), reps = field("reps", "numeric"), unitText = h("i"), ok = h("button.ok", { type: "button" }, "✓");
    let changedAt = 0;
    const usable = () => { const was = last && (last.sets[i] || last.sets[last.sets.length - 1]); return was && (!e.steps || was.load === step) ? was : null; };
    // Empty weight: take it from the set before, else from last time.
    const guess = () => { const b = now().slice(0, i).filter(Boolean).pop(); return b ? b.load : usable() ? usable().load : null; };
    const refresh = () => {
      const s = now()[i];
      if (s) { if (kg) kg.value = s.load; reps.value = s.reps; }
      if (kg) kg.placeholder = guess() ?? "–";
      reps.placeholder = usable() ? usable().reps : "–";
      unitText.textContent = unit();
      ok.setAttribute("aria-pressed", String(!!s));
      ok.setAttribute("aria-label", s ? `Clear set ${i + 1}` : `Set ${i + 1} done`);
    };
    const put = (value) => { saveSet(e, i, value); if (!value) { if (kg) kg.value = ""; reps.value = ""; } rows.forEach((r) => r.refresh()); mark(); clock(); };
    const store = (fill) => {
      const s = now()[i];
      let load = e.steps ? step : L.parseNum(kg.value, 0, 600), r = L.parseNum(reps.value, 1, 600);
      if (Number.isNaN(load) || Number.isNaN(r)) return toast("Enter a number, for example 42.5 kg and 8 reps.");
      if (fill && r === null && usable()) r = usable().reps;
      if (load === null) load = guess();
      if (r === null && s) return put(null);
      if (r === null || load === null) { if (fill || r !== null) toast("Enter weight and reps first."); return; }
      put({ load, reps: Math.max(1, Math.round(r)) });
    };
    const edited = () => { const s = now()[i]; return !s || (kg && L.parseNum(kg.value, 0, 600) !== s.load) || L.parseNum(reps.value, 1, 600) !== s.reps; };
    if (kg) kg.addEventListener("change", () => { if (now()[i]) { changedAt = Date.now(); store(); } });
    reps.addEventListener("change", () => { changedAt = Date.now(); store(); });
    for (const f of [kg, reps]) if (f) f.addEventListener("keydown", (ev) => { if (ev.key === "Enter") f.blur(); });
    // Leaving a field by tapping the tick has already saved the set, so that tap must not clear it.
    ok.addEventListener("click", () => { if (edited()) store(true); else if (Date.now() - changedAt > 700) put(null); });
    const el = h(e.steps ? "div.set.two" : "div.set", {}, String(i + 1), kg && h("span.box", {}, kg, h("i", {}, "kg")), h("span.box", {}, reps, unitText), ok);
    return { el, refresh };
  });
  sets.append(...rows.map((r) => r.el));
  const redraw = () => { rows.forEach((r) => r.refresh()); mark(); };
  const target = h("p.note", {}), goal = () => {
    if (!e.steps) target.textContent = `${e.sets} × ${e.lo}–${e.hi}${e.assist ? ". Enter the help in kg, less is better" : ""}`;
    else target.textContent = `Target: ${e.sets} × ${e.steps[step - 1][1]} ${unit()}`;
  };
  goal(); redraw();
  return h("section.card.ex", {}, h("h2", {}, e.name), target,
    last && h("p.note", {}, `Last time, ${fmt(last.date, { day: "numeric", month: "short" })}: ${last.sets.map((x) => G.show(e, x)).join(", ")}`),
    h("p.hint", {}, G.hint(e, past)),
    e.steps && h("select", { "aria-label": `${e.name}, step`, onchange: (ev) => {
      step = Number(ev.target.value);
      const day = state.gym.log[cur], cu = day && day[plan] && day[plan][e.id];
      if (cu) { cu.forEach((x) => { if (x) x.load = step; }); save(state); }
      goal(); redraw();
    } }, e.steps.map((x, i) => h("option", { value: i + 1, selected: i + 1 === step }, `Step ${i + 1}: ${x[0]}`))),
    sets, pr,
    past.length > 0 && h("details", {}, h("summary", {}, `Best: ${G.show(e, record)}. Show history`), past.slice(0, 8).map((x) => h("p", {}, `${fmt(x.date, { day: "numeric", month: "short" })}: ${x.sets.map((y) => G.show(e, y)).join(", ")}`))));
}
function clock() {
  const el = $("#clock"), start = (state.gym.log[cur] || {}).start;
  if (!el) return;
  const t = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  // The first set comes after about 5 minutes of warm-up, so 55 minutes are left of the hour.
  el.textContent = plan !== "home" && cur === today && start ? `First set at ${t(Date.parse(start))}. Leave by ${t(Date.parse(start) + 55 * 60000)}, even with sets undone.` : "";
}
function gymView() {
  plan ||= G.nextPlan(state.gym, cur);
  const type = L.dayType(cur, state.days[cur]), next = G.nextPlan(state.gym, cur);
  const name = h("input.text", { "aria-label": "Name of the exercise", placeholder: "Another exercise", maxlength: 40, autocomplete: "off" });
  const add = () => {
    const v = name.value.trim();
    if (!v) return;
    state.gym.extra[plan].push({ id: `x-${Date.now().toString(36)}`, name: v });
    save(state); render();
  };
  const bests = Object.keys(G.PLANS).flatMap((p) => G.exercises(state.gym, p).map((e) => [e, G.best(e, G.history(state.gym, p, e.id))])).filter(([, b]) => b);
  return [
    h("header.nav", {},
      h("button.icon", { type: "button", "aria-label": "Previous day", onclick: () => { cur = L.addDays(cur, -1); plan = null; render(); } }, "‹"),
      h("h1", {}, "Gym", h("small", {}, cur === today ? "Today" : fmt(cur, { weekday: "short", day: "numeric", month: "long" }))),
      h("button.icon", { type: "button", "aria-label": "Next day", disabled: cur >= today, onclick: () => { cur = L.addDays(cur, 1); plan = null; render(); } }, "›")),
    h("div.types", { role: "group", "aria-label": "Session" }, Object.entries(G.PLANS).map(([k, p]) =>
      h("button", { type: "button", "aria-pressed": String(k === plan), onclick: () => { plan = k; render(); } }, p.name))),
    h("p.lead", {}, type === "fast" ? "Fasting day: no training, a 10-minute walk after iftar is enough." : plan === "home" ? "One ladder is enough. 10 minutes." : plan === next ? "Next in your rotation. Tap ✓ to repeat last time's numbers." : `Next in your rotation would be ${G.PLANS[next].name}.`),
    h("p#clock.note", { "aria-live": "polite" }),
    ...G.exercises(state.gym, plan).map(exercise),
    plan !== "home" && h("div.addex", {}, name, h("button.btn.quiet", { type: "button", onclick: add }, "Add")),
    bests.length > 0 && h("section.card.bests", {}, h("h2", {}, "Your best sets"), h("dl.rules", {}, bests.map(([e, b]) => h("div", {}, h("dt", {}, `${e.name}, ${fmt(b.date, { day: "numeric", month: "short" })}`), h("dd", {}, G.show(e, b)))))),
  ];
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
    const list = withPhotos ? (await photos.all()).map((p) => ({ id: p.id, date: p.date, at: p.at, meal: p.meal, kcal: p.kcal, jpeg: b64.to(p.data) })) : [];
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
      .map((p) => ({ id: p.id, date: p.date, at: p.at, data: b64.from(p.jpeg),
        ...(typeof p.meal === "string" ? { meal: p.meal.slice(0, 60) } : {}), ...(Number.isInteger(p.kcal) && p.kcal > 0 && p.kcal <= 5000 ? { kcal: p.kcal } : {}) }));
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
  $("main").replaceChildren(...(tab === "day" ? dayView() : tab === "gym" ? gymView() : tab === "week" ? weekView() : moreView()).filter(Boolean));
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false"));
  if (tab === "day") { renderLevel(); showPhotos(); }
  if (tab === "gym") clock();
  if (tab === "week") weekPhotos();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => {
  tab = b.dataset.tab;
  if (tab === "day" || tab === "gym") { cur = today; plan = null; }
  if (tab === "week") week = L.mondayOf(today);
  render(); scrollTo(0, 0);
}));
// Opened again on a new day: jump to it.
document.addEventListener("visibilitychange", () => {
  const t = L.logicalToday();
  if (!document.hidden && t !== today) { today = t; cur = t; plan = null; week = L.mondayOf(t); render(); }
});
render();
if (first.error) toast(first.error);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
