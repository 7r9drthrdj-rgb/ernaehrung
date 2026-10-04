# Ernährung

Persönliche Ernährungs-Tracking-Web-App, die sich auf dem iPhone installieren lässt. Für eine Person, ohne Konto und ohne Server.
**Alle Daten bleiben im Browser-Speicher des Geräts.** Dieses Repository enthält nur den Code, keine persönlichen Daten.

> Ersetzt keine ärztliche Beratung oder Ernährungsberatung. Die Berechnungen liefern Schätzwerte.

## Phase 1 (dieser Stand)
- Profil + Zielberechnung (kcal, Protein, Fett, KH) mit Rechenweg, Untergrenze und Tempo-Schutz
- 1-Tap-Mahlzeitenvorlagen (Mealplan F1–F6), Portionen anpassbar, Rückgängig
- Eigene Lebensmittel (pro 100 g) und Rezepte aus eigenen Lebensmitteln
- Schnelleintrag (kcal grob schätzen)
- Fastentag-Modus (keine Warnungen wegen „zu wenig“ an Fastentagen)
- Backup als JSON-Datei (Export über das Teilen-Menü bzw. Download, Import mit Prüfung)
- Funktioniert offline (Service Worker)

## Berechnung & Quellen
| Schritt | Formel / Wert | Quelle |
|---|---|---|
| Grundumsatz | Mifflin-St Jeor: 10·kg + 6,25·cm − 5·Jahre + 5 (♂) / − 161 (♀) | Mifflin et al. 1990; Frankenfield et al., J Am Diet Assoc 2005 |
| Gesamtumsatz | Grundumsatz × PAL (1,4–1,8), +0,3 bei Sport 4–5×/Woche | DGE, FAQ Energiezufuhr |
| Tempo | 0,25–1 % Körpergewicht/Woche, Standard 0,5 % | Helms, Aragon & Fitschen, JISSN 2014 |
| Harte Grenzen | max. 0,9 kg/Woche, Defizit max. 1000 kcal/Tag | NHLBI Clinical Guidelines 1998 |
| Untergrenze | max(Grundumsatz, 1200 ♂ / 1000 ♀ kcal) | NHLBI 1998; „nie unter Grundumsatz“ = eigene, vorsichtige Annahme |
| Protein | 1,6–2,2 g/kg, Standard 2,0 | Morton et al., Br J Sports Med 2018 |
| Fett | 25 % der kcal | im Bereich 15–30 % nach Helms et al. 2014 |
| Kohlenhydrate | Rest | — |
| kcal ↔ kg | 7700 kcal/kg | vereinfachte Faustregel (Annahme) |

Das Ziel wird auf 10 kcal **auf**gerundet, damit die Rundung das Defizit nie über die Grenzen hebt.

**Beispiel (Testprofil 1):** ♂, 21 J, 175 cm, 90 kg, PAL 1,5, 0,5 %/Woche
Grundumsatz = 900 + 1093,75 − 105 + 5 = **1893,75** · Gesamtumsatz = × 1,5 = **2840,6** ·
Defizit = 0,45 kg × 7700 / 7 = 495 → 2345,6 → aufgerundet **2350 kcal** ·
Protein 2,0 × 90 = **180 g** · Fett 2350 × 0,25 / 9 = **65 g** · KH (2350 − 720 − 585) / 4 = **261 g**

## Tests
```
node --test tests/calc.test.mjs
```
11 Tests: 2 Beispielprofile, unabhängig nachgerechnet, dazu Untergrenze, Tempo-Grenzen, ungültige Eingaben, Rundung, Komma-Eingabe sowie Datum über Mitternacht, Jahreswechsel und Zeitumstellung.
Zusätzlich gibt es einen Browser-Durchlauf (Playwright, iPhone-Viewport, 27 Prüfungen), der nicht im Repo liegt.

## Daten
Lebensmitteldaten in Phase 2: Bundeslebensmittelschlüssel (BLS) 4.0, Max Rubner-Institut, CC BY 4.0 · Open Food Facts, ODbL.
