/* ================================================================
   HIER STELLEN SIE ALLES EIN. Die anderen Dateien brauchen Sie
   für Farben, Texte und Felder nicht anzufassen.
   ================================================================ */
const CONFIG = {

  appName: "Darts Team",

  /* ---------- 1. FARBEN ---------- */
  farben: {
    haupt:       "#0e4a3c",   // Kopfzeile, große Flächen
    akzent:      "#d2362b",   // Knöpfe, aktiver Menüpunkt
    hintergrund: "#eaf0ed",   // Seitenhintergrund
    karte:       "#ffffff",   // Kästen
    text:        "#14231e",   // Schrift
    grau:        "#5a6b64",   // Nebentexte
    ja:          "#1c7a4a",   // Zusage, bezahlt
    nein:        "#b3261e",   // Absage, offen
    vielleicht:  "#8a5a00"    // Unsicher
  },

  /* ---------- 2. FELDER ----------
     Neues Feld = eine neue Zeile. "id" ist frei wählbar, aber nur
     Kleinbuchstaben ohne Leerzeichen, und jede id nur einmal pro Liste.
     typ: text, number, date, time, textarea, check, select
     Bei select zusätzlich: optionen: ["A", "B"]
     Zeilen mit dem Hinweis BLEIBT nicht löschen, die App braucht sie. */
  felder: {
    spieler: [
      { id: "name",       name: "Name", typ: "text", pflicht: true },      // BLEIBT
      { id: "spitzname",  name: "Spitzname", typ: "text" },
      { id: "telefon",    name: "Telefon", typ: "text" },
      { id: "geburtstag", name: "Geburtstag", typ: "date" },
      { id: "wurfhand",   name: "Wurfhand", typ: "select", optionen: ["Rechts", "Links"] },
      { id: "darts",      name: "Darts (Gewicht, Modell)", typ: "text" },
      { id: "doppel",     name: "Lieblingsdoppel", typ: "text" }
    ],
    termine: [
      { id: "art",     name: "Art", typ: "select", pflicht: true,          // BLEIBT
        optionen: ["Ligaspiel", "Pokalspiel", "Freundschaftsspiel", "Training", "Turnier", "Event"] },
      { id: "titel",   name: "Titel oder Gegner", typ: "text", pflicht: true }, // BLEIBT
      { id: "datum",   name: "Datum", typ: "date", pflicht: true },        // BLEIBT
      { id: "zeit",    name: "Beginn", typ: "time", pflicht: true },       // BLEIBT
      { id: "treff",   name: "Treffpunkt um", typ: "time" },
      { id: "ort",     name: "Ort", typ: "text" },                         // BLEIBT
      { id: "heim",    name: "Heim oder auswärts", typ: "select", optionen: ["Heim", "Auswärts"] },
      { id: "notiz",   name: "Notiz", typ: "textarea" },
      { id: "ergebnis", name: "Ergebnis (wir:Gegner)", typ: "text" }       // BLEIBT
    ],
    tabelle: [
      { id: "team",   name: "Mannschaft", typ: "text", pflicht: true },    // BLEIBT
      { id: "spiele", name: "Spiele", typ: "number" },                     // BLEIBT
      { id: "punkte", name: "Punkte", typ: "number" },                     // BLEIBT
      { id: "legs",   name: "Legs", typ: "text" }                          // BLEIBT
    ]
  },

  /* ---------- 3. MANNSCHAFTEN ----------
     Startgruppen für einen neuen Verein. Danach in der App unter
     "Mehr > Gruppen" ändern und neue anlegen. */
  gruppen: ["1. Mannschaft", "2. Mannschaft"],
  // Bei diesen Terminarten gibt es die Liste "Wer fährt mit?"
  mitfahrArten: ["Ligaspiel", "Pokalspiel", "Freundschaftsspiel", "Turnier"],

  /* ---------- 4. STRAFENKATALOG FÜR EINEN NEUEN VEREIN ---------- */
  strafen: [
    { text: "Zu spät am Treffpunkt", betrag: 2 },
    { text: "Absage am Spieltag", betrag: 5 },
    { text: "Handy klingelt beim Spiel", betrag: 1 },
    { text: "Drei Darts, 3 Punkte oder weniger", betrag: 0.5 }
  ],

  /* ---------- 5. FIREBASE ----------
     Leer = Testmodus, Daten liegen nur auf diesem Gerät.
     Für alle Mitglieder hier die Werte aus Firebase eintragen. */
  firebase: {
    apiKey: "AIzaSyAwkKUtIfykmcO0CrmyvNi7Tc05Sle_avM",
    authDomain: "wdc-app-2e5f8.firebaseapp.com",
    projectId: "wdc-app-2e5f8",
    appId: "1:1024714597968:web:ad06ff22c84112455ed355"
  }
};
