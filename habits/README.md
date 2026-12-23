# Habits

One-minute daily log. Static files, no build step, no account, no server.

- `logic.js`: day levels, weekly averages, the weight advice from the plan
- `gym.js`: exercises, rotation, last time, best sets, when to add weight
- `menu.js`: calories and protein of the plan's meals, for labelling photos
- `store.js`: storage on the device (`localStorage` key `habits.v1`, photos in IndexedDB `habits-photos`) and backup checks
- `app.js`, `index.html`: the four screens
- `sw.js`: offline copy. Raise the number in `CACHE` when files change

It needs an HTTPS address to install on an iPhone. Opening `index.html` as a file does not work.
To try it on a computer: `python3 -m http.server` in this folder, then open http://localhost:8000.

Days are keyed `YYYY-MM-DD` with `fasting: true` on fasting days, as in the "Ernährung" app, so the data can be moved there later. That import does not exist yet.
