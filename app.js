"use strict";
/* ---------- Helfer ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const neuId = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const heute = () => iso(new Date());
const tagPlus = (s, n) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const dat = s => s ? new Date(s + "T12:00").toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long" }) : "";
const eur = n => Number(n || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const toast = t => { const e = $("#toast"); e.textContent = t; e.className = "an"; clearTimeout(toast.t); toast.t = setTimeout(() => e.className = "", 2600); };
const speicher = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
for (const [k, v] of Object.entries(CONFIG.farben)) document.documentElement.style.setProperty("--" + k, v);
document.title = CONFIG.appName;

const ROLLEN = { vorstand: "Vorstand", abteilungsleiter: "Abteilungsleiter Dart", mannschaft: "Mannschaftsverantwortlicher", kassenwart: "Kassenwart", spieler: "Spieler", eltern: "Eltern" };
const LISTEN = ["spieler", "termine", "zusagen", "mitfahrer", "katalog", "buchungen", "nachrichten", "aufgaben", "umfragen", "stimmen", "partien", "tabelle"];
const S = { seite: "start", id: null, tab: "", grp: "", ich: null, team: null, teams: [], d: {}, saison: null, partie: speicher.get("partie") };
const leeren = () => LISTEN.forEach(l => S.d[l] = []);
leeren();
const L = l => S.d[l];
const finde = (l, id) => L(l).find(x => x.id === id);

/* ---------- Datenspeicher: Testmodus oder Firebase ---------- */
const online = !!CONFIG.firebase.apiKey;
let DB;

const Lokal = {
  start() {
    const alt = speicher.get("dartsteam2");
    S.ich = { uid: "ich" };
    if (alt) { S.team = alt.team; LISTEN.forEach(l => S.d[l] = alt.d[l] || []); } else beispiel();
    S.teams = [S.team.id]; this.sichern(); zeige();
  },
  sichern() { speicher.set("dartsteam2", { team: S.team, d: S.d }); },
  async put(l, o) { const i = L(l).findIndex(x => x.id === o.id); i < 0 ? L(l).push(o) : L(l)[i] = o; this.sichern(); zeige(); },
  async del(l, id) { S.d[l] = L(l).filter(x => x.id !== id); this.sichern(); zeige(); },
  async team(p) { Object.assign(S.team, p); this.sichern(); zeige(); },
  async rolle(uid, r, g = []) { r ? S.team.members[uid] = r : delete S.team.members[uid]; S.team.leitet[uid] = g; this.sichern(); zeige(); }
};

const Feuer = {
  stopp: [],
  async start() {
    const v = "https://www.gstatic.com/firebasejs/10.12.2/firebase-";
    for (const n of ["app", "auth", "firestore"]) await new Promise((ok, nein) => {
      const s = document.createElement("script"); s.src = v + n + "-compat.js"; s.onload = ok; s.onerror = () => nein(new Error("Keine Verbindung zu Firebase")); document.head.append(s);
    });
    firebase.initializeApp(CONFIG.firebase);
    this.f = firebase.firestore();
    firebase.auth().onAuthStateChanged(async u => {
      this.schluss(); S.team = null; leeren();
      S.ich = u ? { uid: u.uid, mail: u.email, name: u.displayName || "" } : null;
      if (u) try {
        const doc = await this.f.doc("users/" + u.uid).get();
        S.teams = doc.exists ? doc.data().teams || [] : [];
        const letzte = speicher.get("letztesTeam");
        const code = new URLSearchParams(location.search).get("code");
        if (S.teams.length && !(code && !S.teams.includes(code))) this.oeffne(S.teams.includes(letzte) ? letzte : S.teams[0]);
      } catch (e) { fehler(e); }
      zeige();
    });
  },
  schluss() { this.stopp.forEach(x => x()); this.stopp = []; },
  oeffne(id) {
    this.schluss(); leeren(); this.geprueft = null; S.team = null; S.saison = null; speicher.set("letztesTeam", id);
    const ref = this.f.doc("teams/" + id);
    this.stopp.push(ref.onSnapshot(s => {
      const t = s.data();
      if (!t || !t.members[S.ich.uid]) { this.schluss(); S.team = null; leeren(); return zeige(); }
      const erst = !S.team; S.team = { ...t, id };
      if (erst) LISTEN.forEach(l => this.stopp.push(ref.collection(l).onSnapshot(q => { S.d[l] = q.docs.map(x => ({ ...x.data(), id: x.id })); if (l === "spieler" && !q.metadata?.fromCache) this.profilPruefen(ref); zeige(); }, fehler)));
      zeige();
    }, fehler));
  },
  /* Ist jemand Mitglied, aber sein Profil fehlt, wird es hier nachgeholt. */
  profilPruefen(ref) {
    if (this.geprueft === ref.id) return;
    this.geprueft = ref.id;
    if (!finde("spieler", S.ich.uid)) ref.collection("spieler").doc(S.ich.uid).set({ name: S.ich.name || S.ich.mail, weg: false }, { merge: true }).catch(fehler);
  },
  ref(l) { return this.f.collection(`teams/${S.team.id}/${l}`); },
  put(l, o) { const { id, ...r } = JSON.parse(JSON.stringify(o)); return this.ref(l).doc(id).set(r); },
  del(l, id) { return this.ref(l).doc(id).delete(); },
  team(p) { return this.f.doc("teams/" + S.team.id).update(p); },
  rolle(uid, r, g = []) { const P = firebase.firestore.FieldPath; return this.f.doc("teams/" + S.team.id).update(new P("members", uid), r || firebase.firestore.FieldValue.delete(), new P("leitet", uid), g, "letzte", uid); },
  austritt() { return this.f.doc("teams/" + S.team.id).update(new firebase.firestore.FieldPath("members", S.ich.uid), firebase.firestore.FieldValue.delete()); },
  merke(id, rein) { const F = firebase.firestore.FieldValue; return this.f.doc("users/" + S.ich.uid).set({ teams: rein ? F.arrayUnion(id) : F.arrayRemove(id) }, { merge: true }); },
  async neu(name) {
    const id = neuId(10), r = this.f.doc("teams/" + id);
    await r.set({ name, saison: saisonJetzt(), saisons: [saisonJetzt()], members: { [S.ich.uid]: "vorstand" }, leitet: {}, letzte: "", gruppen: startGruppen() });
    await r.collection("spieler").doc(S.ich.uid).set({ name: S.ich.name || S.ich.mail });
    for (const s of CONFIG.strafen) await r.collection("katalog").doc(neuId()).set(s);
    await this.merke(id, true); S.teams.push(id); this.oeffne(id);
  },
  async beitritt(code) {
    const r = this.f.doc("teams/" + code), s = await r.get();
    if (!s.exists) throw new Error("Diesen Vereins-Code gibt es nicht.");
    if (!s.data().members[S.ich.uid]) {
      await r.update(new firebase.firestore.FieldPath("members", S.ich.uid), "spieler");
      await r.collection("spieler").doc(S.ich.uid).set({ name: S.ich.name || S.ich.mail, weg: false }, { merge: true });
    }
    await this.merke(code, true); if (!S.teams.includes(code)) S.teams.push(code);
    history.replaceState(null, "", location.pathname); this.oeffne(code);
  }
};
function fehler(e) {
  console.error(e);
  const m = { "auth/invalid-credential": "E-Mail oder Passwort stimmt nicht.", "auth/email-already-in-use": "Diese E-Mail ist schon registriert.", "auth/weak-password": "Das Passwort braucht mindestens 6 Zeichen.", "auth/invalid-email": "Das ist keine gültige E-Mail.", "permission-denied": "Dafür fehlt Ihnen die Berechtigung." };
  toast(m[e.code] || e.message || "Etwas ist schiefgelaufen.");
}
function saisonJetzt() { const d = new Date(), j = d.getFullYear() - (d.getMonth() < 6 ? 1 : 0); return `${j}/${String(j + 1).slice(2)}`; }

const startGruppen = () => Object.fromEntries(CONFIG.gruppen.map((n, i) => ["g" + (i + 1), n]));

function beispiel() {
  const s = saisonJetzt(), h = heute();
  S.team = { id: "testteam", name: "Dart-Abteilung", saison: s, saisons: [s], members: { ich: "vorstand" }, leitet: {}, letzte: "", gruppen: startGruppen() };
  S.d.spieler = [["ich", "Ich (Vorstand)", "g1"], ["p1", "Spieler Eins", "g1"], ["p2", "Spieler Zwei", "g1"], ["p3", "Spieler Drei", "g2"], ["p4", "Spieler Vier", "g2"]].map(([id, name, g]) => ({ id, name, gruppen: [g] }));
  S.d.termine = [
    { id: "t1", fuer: [], saison: s, art: "Training", titel: "Training", datum: tagPlus(h, 3), zeit: "19:30", ort: "Vereinsheim" },
    { id: "t2", fuer: ["g1"], saison: s, art: "Ligaspiel", titel: "Beispiel-Gegner", datum: tagPlus(h, 9), zeit: "20:00", treff: "19:15", ort: "Vereinsheim", heim: "Heim" }];
  S.d.zusagen = [["p1", "ja"], ["p2", "ja"], ["p3", "nein"]].map(([pid, status]) => ({ id: "t1_" + pid, termin: "t1", pid, status, grund: "" }));
  S.d.katalog = CONFIG.strafen.map((x, i) => ({ id: "k" + i, ...x }));
}

/* ---------- Rechte und Abfragen ---------- */
const rolle = () => S.team?.members[S.ich.uid];
const vorstand = () => rolle() === "vorstand";
const leitung = () => vorstand() || rolle() === "abteilungsleiter";
const leitet = () => rolle() === "mannschaft" ? S.team.leitet?.[S.ich.uid] || [] : [];
/* darf: Leitung immer, Mannschaftsverantwortliche nur für eigene Mannschaften. Leeres "fuer" heißt: alle. */
const darf = (fuer = []) => leitung() || (fuer.length > 0 && fuer.every(g => leitet().includes(g)));
const kannAnlegen = () => leitung() || leitet().length > 0;
const gruppen = () => Object.entries(S.team.gruppen || {}).sort((a, b) => a[1].localeCompare(b[1], "de", { numeric: true }));
const gname = g => S.team.gruppen?.[g] || "Gelöschte Gruppe";
const fuerText = (f = []) => f.length ? f.map(gname).join(", ") : "Alle";
const inGrp = (p, f = []) => !f.length || (p.gruppen || []).some(g => f.includes(g));
const meineGrp = () => [...new Set([...leitet(), ...meine().flatMap(p => p.gruppen || [])])];
const sieht = x => leitung() || !(x.fuer || []).length || x.fuer.some(g => meineGrp().includes(g));
const mit = t => { const m = finde("mitfahrer", t.id); return m && (m.frei || darf(t.fuer)) ? m : null; };
const nominiert = (t, p) => { const m = finde("mitfahrer", t.id); return !!m && m.frei && m.dabei.includes(p.id); };
const betrifft = (t, p) => inGrp(p, t.fuer) || nominiert(t, p);
const kassenrecht = () => leitung() || rolle() === "kassenwart";
const saison = () => S.saison || S.team.saison;
const inSaison = l => L(l).filter(x => x.saison === saison());
const kader = () => L("spieler").filter(p => S.team.members[p.id] !== "eltern" && !p.weg).sort((a, b) => a.name.localeCompare(b.name));
const pname = id => finde("spieler", id)?.name || "Unbekannt";
const meine = () => L("spieler").filter(p => !p.weg && ((p.id === S.ich.uid && rolle() !== "eltern") || (p.eltern || []).includes(S.ich.uid)));
const zusage = (t, p) => finde("zusagen", t + "_" + p);
const termine = () => inSaison("termine").filter(t => sieht(t) || meine().some(p => nominiert(t, p))).sort((a, b) => (a.datum + a.zeit).localeCompare(b.datum + b.zeit));
const istSpiel = t => CONFIG.mitfahrArten.includes(t.art);
const imFilter = p => !S.grp || (p.gruppen || []).includes(S.grp);
const ini = n => esc(n.split(/\s+/).map(x => x[0]).slice(0, 2).join("").toUpperCase());

/* ---------- Bausteine ---------- */
const knopf = (a, text, id = "", cls = "") => `<button data-a="${a}" data-id="${esc(id)}" class="${cls}">${text}</button>`;
const zeile = (a, id, links, mitte, rechts = "") => `<button class="zeile" data-a="${a}" data-id="${esc(id)}">${links || "<span></span>"}<span>${mitte}</span>${rechts}</button>`;
const liste = (arr, leer) => arr.length ? `<div class="liste">${arr.join("")}</div>` : `<div class="karte leer">${leer}</div>`;
const tagKopf = d => { const x = new Date(d + "T12:00"); return `<span class="tag">${x.getDate()}<small>${x.toLocaleDateString("de-DE", { month: "short" })}</small></span>`; };
const STAT = { ja: "Dabei", vielleicht: "Unsicher", nein: "Absage" };
const rsvp = (t, p) => `<div class="drei" role="group" aria-label="Zusage ${esc(p.name)}">${Object.entries(STAT).map(([k, n]) => `<button data-a="rsvp" data-id="${t.id}|${p.id}|${k}" aria-pressed="${zusage(t.id, p.id)?.status === k}" class="${zusage(t.id, p.id)?.status === k ? "an " + k : ""}">${n}</button>`).join("")}</div>`;
const terminZeile = t => { const n = L("zusagen").filter(z => z.termin === t.id && z.status === "ja" && kader().some(p => p.id === z.pid)).length; return zeile("termin", t.id, tagKopf(t.datum), `<b>${esc(t.titel)}</b><br><span class="g">${esc(t.art)}, ${esc(t.zeit)} Uhr<br>${esc(fuerText(t.fuer))}</span>`, `<span class="g">${t.ergebnis ? `<b>${esc(t.ergebnis)}</b>` : n + " dabei"}</span>`); };

/* Formular: baut sich aus einer Feldliste selbst. Ohne Felder ist es eine Rückfrage. */
function formular(titel, felder, werte, fertig, loeschen) {
  const d = $("#dlg"), frage = !felder.length;
  d.innerHTML = `<form><h2>${esc(titel)}${frage ? "?" : ""}</h2>${felder.map(f => {
    const v = werte[f.id] ?? "", r = f.pflicht ? "required" : "";
    const opt = (f.optionen || []).map(o => Array.isArray(o) ? o : [o, o]);
    if (f.typ === "check") return `<label class="ck"><input type="checkbox" name="${f.id}" ${v ? "checked" : ""}>${esc(f.name)}</label>`;
    if (f.typ === "multi") return `<fieldset><legend>${esc(f.name)}</legend>${opt.map(([k, n]) => `<label class="ck"><input type="checkbox" name="${f.id}" value="${esc(k)}" ${(v || []).includes(k) ? "checked" : ""}>${esc(n)}</label>`).join("") || "Noch keine Auswahl."}</fieldset>`;
    if (f.typ === "select") return `<label>${esc(f.name)}<select name="${f.id}" ${r}>${f.pflicht ? "" : "<option value=''>Bitte wählen</option>"}${opt.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
    if (f.typ === "textarea") return `<label>${esc(f.name)}<textarea name="${f.id}" rows="4" ${r}>${esc(v)}</textarea></label>`;
    return `<label>${esc(f.name)}<input type="${f.typ}" name="${f.id}" value="${esc(v)}" ${r} ${f.typ === "number" ? `step="${f.step || "any"}" min="${f.min ?? 0}" inputmode="decimal"` : ""}></label>`;
  }).join("")}<div class="akt"><button type="button" data-zu>${frage ? "Nein, zurück" : "Abbrechen"}</button>${frage ? `<button type="button" class="pri" data-weg data-sicher="1">Ja</button>` : `<button class="pri">Speichern</button>`}</div>${loeschen && !frage ? `<div class="akt"><button type="button" class="nein" data-weg>Löschen</button></div>` : ""}</form>`;
  const form = d.querySelector("form");
  d.querySelector("[data-zu]").onclick = () => d.close();
  if (loeschen) d.querySelector("[data-weg]").onclick = async e => {
    if (!e.target.dataset.sicher) { e.target.dataset.sicher = 1; e.target.textContent = "Wirklich löschen?"; return; }
    try { d.close(); await loeschen(); } catch (x) { fehler(x); }
  };
  form.onsubmit = async e => {
    e.preventDefault(); if (frage) return;
    const fd = new FormData(form), o = { ...werte };
    for (const f of felder) o[f.id] = f.typ === "check" ? fd.has(f.id) : f.typ === "multi" ? fd.getAll(f.id) : f.typ === "number" ? (fd.get(f.id) === "" ? "" : Number(fd.get(f.id))) : String(fd.get(f.id) ?? "").trim();
    try { d.close(); await fertig(o); } catch (x) { fehler(x); }
  };
  d.showModal();
}

/* ---------- Seiten ---------- */
const SEITEN = {
  start() {
    const bald = termine().filter(x => x.datum >= heute()), t = bald.find(x => meine().some(p => betrifft(x, p))) || bald[0];
    const dran = t ? meine().filter(p => betrifft(t, p)) : [], ohne = leitung() ? kader().filter(p => !(p.gruppen || []).length).length : 0;
    const offen = L("buchungen").filter(b => ["strafe", "beitrag"].includes(b.art) && !b.bezahlt && meine().some(p => p.id === b.pid)).reduce((s, b) => s + b.betrag, 0);
    const n = L("nachrichten").filter(sieht).sort((a, b) => b.zeit - a.zeit)[0];
    const um = L("umfragen").filter(u => sieht(u) && (!u.bis || u.bis >= heute()) && !finde("stimmen", u.id + "_" + S.ich.uid));
    const auf = L("aufgaben").filter(a => !a.fertig && a.wer === S.ich.uid);
    return `<h2>Nächster Termin</h2>${t ? `<div class="liste" style="margin-bottom:8px">${terminZeile(t)}</div>${dran.map(p => `<div class="karte">${meine().length > 1 ? `<b>${esc(p.name)}</b>` : "Sind Sie dabei?"}${rsvp(t, p)}</div>`).join("")}` : `<div class="karte leer">Kein Termin geplant.</div>`}
    <h2>Für Sie offen</h2>${liste([
      ...(ohne ? [zeile("gehe", "gruppen", "", `Mitglieder ohne Mannschaft<br><span class="g">Bitte einer Gruppe zuordnen</span>`, `<b>${ohne}</b>`)] : []),
      ...(offen ? [zeile("gehe", "kasse", "", `Kasse<br><span class="g">Noch zu zahlen</span>`, `<b class="nein">${eur(offen)}</b>`)] : []),
      ...um.map(u => zeile("gehe", "umfragen", "", `Umfrage<br><span class="g">${esc(u.frage)}</span>`)),
      ...auf.map(a => zeile("gehe", "aufgaben", "", `Aufgabe<br><span class="g">${esc(a.text)}</span>`))], "Alles erledigt.")}
    <h2>Neueste Nachricht</h2>${n ? `<div class="liste">${zeile("gehe", "nachrichten", `<span class="av">${ini(pname(n.uid))}</span>`, `<b>${esc(pname(n.uid))}</b><br>${esc(n.text)}`)}</div>` : `<div class="karte leer">Noch keine Nachricht.</div>`}`;
  },
  termine() {
    const alt = S.tab === "alt", arr = termine().filter(t => alt ? t.datum < heute() : t.datum >= heute()).filter(t => !S.grp || !(t.fuer || []).length || t.fuer.includes(S.grp));
    if (alt) arr.reverse();
    return tabs([["", "Kommende"], ["alt", "Vergangene"]]) + filter() + (kannAnlegen() ? knopf("terminNeu", "Termin anlegen", "", "pri voll") + "<p></p>" : "") + liste(arr.map(terminZeile), alt ? "Noch keine vergangenen Termine." : "Kein Termin geplant.");
  },
  termin() {
    const t = finde("termine", S.id); if (!t) return `<div class="karte leer">Diesen Termin gibt es nicht mehr.</div>`;
    const gr = k => kader().filter(p => betrifft(t, p) && (zusage(t.id, p.id)?.status || "") === k);
    const m = mit(t), ja = m ? kader().filter(p => m.dabei.includes(p.id)) : [], nein = m ? kader().filter(p => inGrp(p, t.fuer) && !m.dabei.includes(p.id)) : [];
    return `<div class="karte"><p><span class="g">Für</span><br>${esc(fuerText(t.fuer))}</p>${CONFIG.felder.termine.filter(f => f.id !== "titel" && t[f.id] !== "" && t[f.id] != null && t[f.id] !== false).map(f => `<p><span class="g">${esc(f.name)}</span><br>${f.typ === "date" ? dat(t[f.id]) : f.typ === "check" ? "Ja" : esc(t[f.id])}</p>`).join("")}
      <div class="akt">${knopf("ics", "In Kalender", t.id)}${knopf("teilen", "Teilen", t.id)}${darf(t.fuer) ? knopf("terminEdit", "Bearbeiten", t.id) : ""}</div></div>
    ${meine().filter(p => betrifft(t, p)).map(p => `<div class="karte"><b>${esc(p.name)}</b>${rsvp(t, p)}</div>`).join("")}
    ${istSpiel(t) ? `<h2>Wer fährt mit?</h2>${m ? `<div class="karte"><p><b class="ja">Dabei (${ja.length})</b><br>${ja.map(p => esc(p.name)).join("<br>") || "Noch niemand"}</p><p><b class="nein">Nicht dabei (${nein.length})</b><br>${nein.map(p => esc(p.name)).join("<br>") || "Niemand"}</p>${m.frei ? "" : `<p class="vielleicht">Entwurf, für die Mannschaft noch nicht sichtbar.</p>`}</div>` : `<div class="karte leer">Noch nicht ausgewählt.</div>`}${darf(t.fuer) ? knopf("mitfahrer", "Spieler auswählen", t.id, "voll") : ""}` : ""}
    ${istSpiel(t) ? "<h2>Rückmeldungen</h2>" : ""}
    ${[["ja", "Dabei"], ["vielleicht", "Unsicher"], ["nein", "Abgesagt"], ["", "Keine Antwort"]].map(([k, n]) => gr(k).length ? `<h2>${n}: ${gr(k).length}</h2>` + liste(gr(k).map(p => zeile(darf(t.fuer) ? "rsvpFuer" : "spieler", darf(t.fuer) ? t.id + "|" + p.id : p.id, `<span class="av">${ini(p.name)}</span>`, esc(p.name) + (zusage(t.id, p.id)?.grund ? `<br><span class="g">${esc(zusage(t.id, p.id).grund)}</span>` : "")))) : "").join("")}`;
  },
  kasse() {
    const b = L("buchungen"), zahlt = x => ["strafe", "beitrag"].includes(x.art);
    const stand = b.reduce((s, x) => s + (x.art === "ausgabe" ? -x.betrag : zahlt(x) && !x.bezahlt ? 0 : x.betrag), 0);
    const kopf = `<div class="karte"><span class="g">Kassenstand</span><div class="gross">${eur(stand)}</div><span class="g">Offen: ${eur(b.filter(x => zahlt(x) && !x.bezahlt).reduce((s, x) => s + x.betrag, 0))}</span></div>` + tabs([["", "Spieler"], ["buch", "Buchungen"], ["kat", "Strafen"]]);
    if (S.tab === "kat") return kopf + (kassenrecht() ? knopf("katalog", "Strafe in Katalog aufnehmen", "", "pri voll") + "<p></p>" : "") + liste(L("katalog").map(k => zeile(kassenrecht() ? "katalog" : "", k.id, "", esc(k.text), `<b>${eur(k.betrag)}</b>`)), "Der Katalog ist leer.");
    if (S.tab === "buch") return kopf + (kassenrecht() ? knopf("buchung", "Buchung eintragen", "", "pri voll") + "<p></p>" : "") + liste([...b].sort((x, y) => y.datum.localeCompare(x.datum)).map(x => zeile(kassenrecht() ? "buchung" : "", x.id, "", `${esc(x.text)}<br><span class="g">${x.pid ? esc(pname(x.pid)) + ", " : ""}${dat(x.datum)}</span>`, `<b class="${x.art === "ausgabe" || (zahlt(x) && !x.bezahlt) ? "nein" : "ja"}">${x.art === "ausgabe" ? "−" : ""}${eur(x.betrag)}${zahlt(x) ? `<br><small>${x.bezahlt ? "bezahlt" : "offen"}</small>` : ""}</b>`)), "Noch keine Buchung.");
    return kopf + (kassenrecht() ? `<div class="akt" style="margin:0 0 14px">${knopf("strafe", "Strafe geben", "", "pri")}${knopf("beitrag", "Beitrag für alle")}</div>` : "") + liste(kader().map(p => { const o = b.filter(x => x.pid === p.id && zahlt(x) && !x.bezahlt).reduce((s, x) => s + x.betrag, 0); return zeile(kassenrecht() && o ? "bezahlt" : "", p.id, `<span class="av">${ini(p.name)}</span>`, esc(p.name), `<b class="${o ? "nein" : "ja"}">${o ? eur(o) : "nichts offen"}</b>`); }), "Noch keine Spieler.") + (kassenrecht() ? `<p class="g">Spieler antippen, um offene Beträge als bezahlt zu markieren.</p>` : "");
  },
  mehr() {
    const p = [["kader", "Mitglieder"], ["gruppen", "Gruppen"], ["statistik", "Statistik"], ["nachrichten", "Nachrichten"], ["umfragen", "Umfragen"], ["aufgaben", "Aufgaben"], ["tabelle", "Tabelle"], ["team", "Verein, Rollen und Saison"]];
    return `<div class="liste">${p.map(([k, n]) => zeile("gehe", k, "", n, `<span class="g">›</span>`)).join("")}</div>`;
  },
  kader() {
    return filter() + (leitung() ? knopf("spielerNeu", "Mitglied ohne Konto anlegen", "", "pri voll") + "<p></p>" : "") + liste(kader().filter(imFilter).map(p => zeile("spieler", p.id, `<span class="av">${ini(p.name)}</span>`, `${esc(p.name)}<br><span class="g">${p.spitzname ? "„" + esc(p.spitzname) + "“ " : ""}${ROLLEN[S.team.members[p.id]] || "Ohne Konto"}, ${esc((p.gruppen || []).map(gname).join(", ") || "ohne Gruppe")}</span>`)), "Hier ist noch niemand.");
  },
  gruppen() {
    return `<p>Alle Mitglieder gehören zu „${esc(S.team.name)}“. Hier teilen Sie sie in Mannschaften oder andere Gruppen auf.</p>` + (leitung() ? knopf("gruppe", "Gruppe anlegen", "", "pri voll") + "<p></p>" : "") + gruppen().map(([g, n]) => { const p = kader().filter(x => (x.gruppen || []).includes(g)), v = Object.keys(S.team.members).filter(u => S.team.members[u] === "mannschaft" && (S.team.leitet?.[u] || []).includes(g)); return `<div class="karte"><b>${esc(n)}</b><p class="g">Verantwortlich: ${v.map(u => esc(pname(u))).join(", ") || "noch niemand"}</p><p>${p.map(x => esc(x.name)).join(", ") || "Noch keine Mitglieder."}</p>${leitung() ? knopf("gruppe", "Bearbeiten", g, "voll") : ""}</div>`; }).join("");
  },
  spieler() {
    const p = finde("spieler", S.id); if (!p) return `<div class="karte leer">Diesen Spieler gibt es nicht mehr.</div>`;
    const s = werte(p.id);
    return `<div class="karte">${CONFIG.felder.spieler.map(f => `<p><span class="g">${esc(f.name)}</span><br>${f.typ === "date" && p[f.id] ? new Date(p[f.id] + "T12:00").toLocaleDateString("de-DE") : f.typ === "check" ? (p[f.id] ? "Ja" : "Nein") : esc(p[f.id]) || "–"}</p>`).join("")}<p><span class="g">Gruppen</span><br>${esc((p.gruppen || []).map(gname).join(", ") || "–")}</p>${(p.eltern || []).length ? `<p><span class="g">Eltern</span><br>${p.eltern.map(e => esc(pname(e))).join(", ")}</p>` : ""}${leitung() || p.id === S.ich.uid ? knopf("spielerEdit", "Bearbeiten", p.id, "voll") : ""}</div><h2>Saison ${esc(saison())}</h2><div class="karte"><p>Average: <b>${s.avg}</b></p><p>Legs: <b>${s.legW} gewonnen, ${s.legN - s.legW} verloren</b></p><p>180er: <b>${s.m180}</b></p><p>Höchstes Finish: <b>${s.hf || "–"}</b></p><p>Checkout-Quote: <b>${s.co}</b></p><p>Beteiligung: <b>${s.bet}</b></p></div>`;
  },
  statistik() {
    const a = kader().filter(imFilter).map(p => ({ p, s: werte(p.id) }));
    if (S.tab === "bet") return tabs([["", "Darts"], ["bet", "Beteiligung"]]) + filter() + `<div class="karte">${a.sort((x, y) => y.s.betN - x.s.betN).map(({ p, s }) => `<div style="margin-bottom:12px">${esc(p.name)} <span class="g">${s.bet}</span><div class="balken"><i style="width:${s.betN}%"></i></div></div>`).join("")}<p class="g">Gezählt werden Zusagen bei vergangenen Terminen.</p></div>`;
    const pa = inSaison("partien").sort((x, y) => y.zeit - x.zeit);
    return tabs([["", "Darts"], ["bet", "Beteiligung"]]) + filter() + `<div class="karte scroll"><table><thead><tr><th>Spieler<th>Avg<th>Legs<th>180<th>HF<th>CO</thead><tbody>${a.sort((x, y) => y.s.avgN - x.s.avgN).map(({ p, s }) => `<tr><td>${esc(p.name)}<td><b>${s.avg}</b><td>${s.legW}:${s.legN - s.legW}<td>${s.m180}<td>${s.hf || "–"}<td>${s.co}</tr>`).join("")}</tbody></table></div><p class="g">HF = höchstes Finish, CO = Checkout-Quote.</p><h2>Letzte Partien</h2>${liste(pa.slice(0, 20).map(x => zeile(leitung() ? "partieWeg" : "", x.id, "", `${esc(x.p[0].name)} gegen ${esc(x.p[1].name)}<br><span class="g">${x.modus}, ${new Date(x.zeit).toLocaleDateString("de-DE")}</span>`, `<b>${legs(x, 0)}:${legs(x, 1)}</b>`)), "Noch keine Partie gespielt.")}`;
  },
  nachrichten() {
    return knopf("nachricht", "Nachricht schreiben", "", "pri voll") + "<p></p>" + (L("nachrichten").filter(sieht).sort((a, b) => b.zeit - a.zeit).slice(0, 100).map(n => `<div class="karte"><div style="display:flex;gap:10px;align-items:center"><span class="av">${ini(pname(n.uid))}</span><span class="wachs"><b>${esc(pname(n.uid))}</b><br><span class="g">${new Date(n.zeit).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}, an ${esc(fuerText(n.fuer))}</span></span>${leitung() || n.uid === S.ich.uid ? knopf("nachrichtWeg", "Löschen", n.id) : ""}</div><p style="white-space:pre-wrap;margin:10px 0 0;overflow-wrap:anywhere">${esc(n.text)}</p></div>`).join("") || `<div class="karte leer">Noch keine Nachricht.</div>`);
  },
  umfragen() {
    return (kannAnlegen() ? knopf("umfrage", "Umfrage starten", "", "pri voll") + "<p></p>" : "") + (L("umfragen").filter(sieht).sort((a, b) => b.zeit - a.zeit).map(u => {
      const st = L("stimmen").filter(s => s.umfrage === u.id), my = st.find(s => s.uid === S.ich.uid)?.wahl || [], zu = u.bis && u.bis < heute();
      return `<div class="karte"><b>${esc(u.frage)}</b><p class="g">Für ${esc(fuerText(u.fuer))}. ${u.mehrfach ? "Mehrere Antworten möglich. " : ""}${zu ? "Beendet." : u.bis ? "Bis " + dat(u.bis) : ""}</p>${u.optionen.map((o, i) => { const n = st.filter(s => s.wahl.includes(i)).length; return `<button class="voll" style="text-align:left;margin-bottom:8px" aria-pressed="${my.includes(i)}" ${zu ? "disabled" : ""} data-a="stimme" data-id="${u.id}|${i}">${my.includes(i) ? "✓ " : ""}${esc(o)} <span class="g">${n}</span><div class="balken"><i style="width:${st.length ? n / st.length * 100 : 0}%"></i></div></button>`; }).join("")}${darf(u.fuer) ? knopf("umfrageWeg", "Umfrage löschen", u.id) : ""}</div>`;
    }).join("") || `<div class="karte leer">Keine Umfrage.</div>`);
  },
  aufgaben() {
    return (kannAnlegen() ? knopf("aufgabe", "Aufgabe anlegen", "", "pri voll") + "<p></p>" : "") + (L("aufgaben").filter(a => sieht(a) || a.wer === S.ich.uid).sort((a, b) => !!a.fertig - !!b.fertig || (a.bis || "9").localeCompare(b.bis || "9")).map(a => `<div class="karte"><b>${a.fertig ? "✓ " : ""}${esc(a.text)}</b><p class="g">${a.wer ? esc(pname(a.wer)) : "Noch niemand"}, ${esc(fuerText(a.fuer))}${a.bis ? ", bis " + dat(a.bis) : ""}</p><div class="akt">${!a.wer && !a.fertig ? knopf("aufgabeNimm", "Übernehme ich", a.id) : ""}${a.wer === S.ich.uid || darf(a.fuer) ? knopf("aufgabeOk", a.fertig ? "Wieder öffnen" : "Erledigt", a.id) : ""}${darf(a.fuer) ? knopf("aufgabe", "Bearbeiten", a.id) : ""}</div></div>`).join("") || `<div class="karte leer">Keine Aufgabe.</div>`);
  },
  tabelle() {
    const gs = gruppen().map(g => g[0]), g = gs.includes(S.grp) ? S.grp : meineGrp().find(x => gs.includes(x)) || gs[0];
    if (!g) return `<div class="karte leer">Bitte zuerst eine Gruppe anlegen.</div>`;
    const chef = () => darf([g]), F = CONFIG.felder.tabelle, t = inSaison("tabelle").filter(x => x.gruppe === g).sort((a, b) => (b.punkte || 0) - (a.punkte || 0));
    return filter(g) + (chef() ? knopf("tabelle", "Mannschaft eintragen", "|" + g, "pri voll") + "<p></p>" : "") + (t.length ? `<div class="karte scroll"><table><thead><tr>${F.map(f => `<th>${esc(f.name)}`).join("")}${chef() ? "<th>" : ""}</thead><tbody>${t.map((x, i) => `<tr>${F.map((f, j) => `<td>${j ? "" : i + 1 + ". "}${f.typ === "check" ? (x[f.id] ? "Ja" : "Nein") : esc(x[f.id])}`).join("")}${chef() ? `<td>${knopf("tabelle", "Ändern", x.id + "|" + g)}` : ""}</tr>`).join("")}</tbody></table></div>` : `<div class="karte leer">Noch keine Mannschaft eingetragen.</div>`);
  },
  team() {
    return `<div class="karte"><span class="g">Vereins-Code</span><p style="font-size:22px;font-weight:700">${esc(S.team.id)}</p>${knopf("einladen", "Einladung teilen", "", "pri voll")}${online ? "" : `<p class="g" style="margin-top:10px">Testmodus: Die Daten liegen nur auf diesem Gerät. Einladungen klappen erst mit Firebase.</p>`}</div>
    <h2>Rollen</h2>${liste(Object.entries(S.team.members).map(([u, r]) => zeile(darfRolle(u) ? "rolle" : "", u, `<span class="av">${ini(pname(u))}</span>`, `${esc(pname(u))}<br><span class="g">${ROLLEN[r]}${r === "mannschaft" ? ": " + esc((S.team.leitet?.[u] || []).map(gname).join(", ") || "keine Mannschaft") : ""}</span>`)), "")}
    <h2>Saison</h2><div class="liste">${[...S.team.saisons].reverse().map(s => zeile("saison", s, "", esc(s) + (s === S.team.saison ? " (aktuell)" : " (Archiv)"), s === saison() ? "<b>✓</b>" : "")).join("")}</div>${vorstand() ? knopf("saisonNeu", "Neue Saison starten", "", "voll") : ""}
    <h2>Konto</h2><div class="liste">${online ? S.teams.filter(t => t !== S.team.id).map(t => zeile("wechsel", t, "", "Zu Verein " + esc(t) + " wechseln")).join("") + zeile("weiteres", "", "", "Weiteren Verein hinzufügen") + zeile("verlassen", "", "", "Diesen Verein verlassen") + zeile("abmelden", "", "", "Abmelden") : zeile("zuruecksetzen", "", "", "Testdaten zurücksetzen")}</div>`;
  },
  spiel() {
    const g = S.partie;
    if (!g) return `<div class="karte"><h2>Neue Partie</h2><p>501, 301 oder 701 mitschreiben. Average, 180er und Finishes landen in der Statistik.</p>${knopf("partieNeu", "Partie starten", "", "pri voll")}</div>`;
    const l = g.legs.at(-1), r = [rest(g, 0), rest(g, 1)], d = dran(g), aus = sieger(g);
    const seite = i => { const v = l.seq.filter(x => x.w === i); return `<div class="${!aus && d === i ? "dran" : ""}"><b>${esc(g.p[i].name)}</b><div class="rest">${r[i]}</div><span class="g">Legs ${legs(g, i)}, Avg ${schnitt(g.legs.flatMap(x => x.seq).filter(x => x.w === i))}<br>Letzte: ${v.length ? v.at(-1).s : "–"}</span></div>`; };
    if (aus) return `<div class="duell">${seite(0)}${seite(1)}</div><div class="karte"><h2>${esc(g.p[aus - 1].name)} gewinnt ${legs(g, aus - 1)}:${legs(g, 2 - aus)}</h2>${knopf("partieSpeichern", "Partie speichern", "", "pri voll")}<div class="akt">${knopf("undo", "Letzte Aufnahme zurück")}</div></div>`;
    const nah = r[d] <= 170, w = (feld, von, text) => `<div class="wahl"><span>${text}</span>${[0, 1, 2, 3].slice(von).map(n => `<button data-a="${feld}" data-id="${n}" aria-pressed="${g[feld] === n}" class="${g[feld] === n ? "an" : ""}">${n}</button>`).join("")}</div>`;
    return `<div class="duell">${seite(0)}${seite(1)}</div><div class="karte"><div class="ein" aria-live="polite">${g.ein || "<span class='g'>Punkte</span>"}</div>${nah ? (g.dout ? w("dd", 0, "Darts aufs Doppel") : "") + w("nd", 1, "Darts beim Finish") : ""}<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => knopf("ziffer", n, n)).join("")}<button data-a="loesch" aria-label="Ziffer löschen">⌫</button>${knopf("ziffer", 0, 0)}${knopf("wurf", "OK", "", "pri")}</div><div class="akt">${knopf("undo", "Zurück")}${knopf("ueber", "Überworfen")}${nah ? knopf("finish", "Finish " + r[d]) : ""}</div><div class="akt">${knopf("abbruch", "Partie abbrechen", "", "nein")}</div></div>`;
  }
};
const filter = nur => gruppen().length ? `<div class="filter" role="group" aria-label="Gruppe">${[...(nur ? [] : [["", "Alle"]]), ...gruppen()].map(([k, n]) => `<button data-a="grp" data-id="${esc(k)}" aria-pressed="${(nur || S.grp) === k}" class="${(nur || S.grp) === k ? "an" : ""}">${esc(n)}</button>`).join("")}</div>` : "";
const darfRolle = u => vorstand() || (leitung() && !["vorstand", "abteilungsleiter"].includes(S.team.members[u]));
const tabs = a => `<div class="tabs">${a.map(([k, n]) => `<button data-a="tab" data-id="${k}" aria-pressed="${S.tab === k}" class="${S.tab === k ? "an" : ""}">${n}</button>`).join("")}</div>`;

/* ---------- Darts-Zähler ---------- */
const rest = (g, i) => g.modus - g.legs.at(-1).seq.filter(x => x.w === i).reduce((s, x) => s + x.s, 0);
const dran = g => (g.legs.length - 1 + g.legs.at(-1).seq.length) % 2;
const legs = (g, i) => g.legs.filter(l => l.sieger === i).length;
const sieger = g => legs(g, 0) >= g.ziel ? 1 : legs(g, 1) >= g.ziel ? 2 : 0;
const schnitt = v => { const d = v.reduce((s, x) => s + x.d, 0); return d ? (v.reduce((s, x) => s + x.s, 0) / d * 3).toFixed(1).replace(".", ",") : "–"; };
const UNMOEGLICH = [163, 166, 169, 172, 173, 175, 176, 178, 179], KEIN_FINISH = [159, 162, 163, 165, 166, 168, 169];
function wurf(s, bust) {
  const g = S.partie, i = dran(g), r = rest(g, i);
  if (!bust && (s > 180 || UNMOEGLICH.includes(s))) return toast(s + " geht mit drei Darts nicht.");
  const neu = r - s;
  if (!bust && (neu < 0 || (g.dout && neu === 1))) { bust = true; toast("Überworfen"); }
  if (!bust && neu === 0 && g.dout && (r > 170 || KEIN_FINISH.includes(r))) return toast(r + " ist kein mögliches Finish.");
  const aus = !bust && neu === 0;
  g.legs.at(-1).seq.push({ w: i, s: bust ? 0 : s, d: aus ? g.nd : 3, dd: g.dout ? Math.max(aus ? 1 : 0, Math.min(g.dd, aus ? g.nd : 3)) : 0, f: aus ? r : 0 });
  if (aus) { g.legs.at(-1).sieger = i; if (!sieger(g)) { g.legs.push({ seq: [], sieger: -1 }); toast("Leg für " + g.p[i].name); } }
  partieStand();
}
function partieStand() { if (S.partie) Object.assign(S.partie, { ein: "", dd: 0, nd: 3 }); speicher.set("partie", S.partie); zeige(); }
function werte(pid) {
  let v = [], legW = 0, legN = 0;
  for (const g of inSaison("partien")) g.p.forEach((p, i) => { if (p.pid !== pid) return; for (const l of g.legs) if (l.sieger >= 0) { legN++; if (l.sieger === i) legW++; v.push(...l.seq.filter(x => x.w === i)); } });
  const dd = v.reduce((s, x) => s + x.dd, 0), tr = v.filter(x => x.f && x.dd).length, darts = v.reduce((s, x) => s + x.d, 0);
  const ich = finde("spieler", pid), alt = inSaison("termine").filter(t => t.datum < heute() && ich && betrifft(t, ich)), da = alt.filter(t => zusage(t.id, pid)?.status === "ja").length;
  return { legW, legN, avg: schnitt(v), avgN: darts ? v.reduce((s, x) => s + x.s, 0) / darts : -1, m180: v.filter(x => x.s === 180).length, hf: Math.max(0, ...v.map(x => x.f)), co: dd ? Math.round(tr / dd * 100) + " %" : "–", bet: `${da} von ${alt.length}`, betN: alt.length ? da / alt.length * 100 : 0 };
}

/* ---------- Aktionen ---------- */
const spielerOpt = () => kader().map(p => [p.id, p.name]);
const FUER = alleDa => ({ id: "fuer", typ: "multi", name: alleDa ? "Für wen? Nichts angekreuzt heißt: alle" : "Für welche Mannschaft?", optionen: gruppen().filter(([g]) => leitung() || (alleDa ? meineGrp() : leitet()).includes(g)) });
const fuerStart = () => leitet().length === 1 ? [...leitet()] : [];
const fuerOk = o => darf(o.fuer) || (toast("Nicht gespeichert: Bitte eine Mannschaft ankreuzen."), false);
async function teile(text, url) {
  try { if (navigator.share) return await navigator.share(url ? { text, url } : { text }); await navigator.clipboard.writeText(text + (url ? " " + url : "")); toast("In die Zwischenablage kopiert"); }
  catch (e) { if (e.name !== "AbortError") formular("Zum Kopieren", [{ id: "x", name: "Text", typ: "textarea" }], { x: text + (url ? " " + url : "") }, () => {}); }
}
const A = {
  gehe: id => gehe(id), tab: id => { S.tab = id; zeige(); }, grp: id => { S.grp = id; zeige(); }, termin: id => gehe("termin", id), spieler: id => gehe("spieler", id),
  zurueck: () => gehe({ termin: "termine", spieler: "kader" }[S.seite] || "mehr"),
  async rsvp(id) {
    const [termin, pid, status] = id.split("|"), o = { id: termin + "_" + pid, termin, pid, status, grund: "" };
    if (status === "ja") return DB.put("zusagen", o);
    formular(STAT[status], [{ id: "grund", name: "Grund (freiwillig, sieht das ganze Team)", typ: "text" }], o, x => DB.put("zusagen", x));
  },
  rsvpFuer(id) {
    const [termin, pid] = id.split("|"), z = zusage(termin, pid) || {};
    formular(pname(pid), [{ id: "status", name: "Status", typ: "select", pflicht: true, optionen: Object.entries(STAT) }, { id: "grund", name: "Grund", typ: "text" }], { grund: "", ...z, id: termin + "_" + pid, termin, pid }, x => DB.put("zusagen", x));
  },
  terminNeu() {
    formular("Neuer Termin", [FUER(leitung()), ...CONFIG.felder.termine.filter(f => f.id !== "ergebnis"), { id: "wdh", name: "Wie viele Wochen wiederholen? (leer = einmalig)", typ: "number", step: 1 }], { datum: heute(), zeit: "19:30", fuer: fuerStart() }, async ({ wdh, ...o }) => {
      if (!fuerOk(o)) return;
      const n = Math.min(52, Math.max(1, Number(wdh) || 1));
      for (let i = 0; i < n; i++) await DB.put("termine", { ...o, id: neuId(), saison: S.team.saison, datum: tagPlus(o.datum, i * 7) });
      toast(n > 1 ? n + " Termine angelegt" : "Termin angelegt");
    });
  },
  terminEdit(id) { formular("Termin bearbeiten", [FUER(leitung()), ...CONFIG.felder.termine], finde("termine", id), o => fuerOk(o) && DB.put("termine", o), async () => { for (const z of L("zusagen").filter(z => z.termin === id)) await DB.del("zusagen", z.id); if (finde("mitfahrer", id)) await DB.del("mitfahrer", id); await DB.del("termine", id); gehe("termine"); }); },
  mitfahrer(id) {
    const t = finde("termine", id), m = finde("mitfahrer", id), antwort = { ja: "zugesagt", nein: "abgesagt", vielleicht: "unsicher" };
    const opt = kader().sort((a, b) => inGrp(b, t.fuer) - inGrp(a, t.fuer)).map(p => [p.id, `${p.name} (${antwort[zusage(id, p.id)?.status] || "keine Antwort"}${inGrp(p, t.fuer) ? "" : ", " + ((p.gruppen || []).map(gname).join(", ") || "ohne Gruppe")})`]);
    formular("Wer fährt mit?", [{ id: "dabei", name: "Angekreuzt heißt: dabei", typ: "multi", optionen: opt }, { id: "frei", name: "Für die Mannschaft sichtbar machen", typ: "check" }],
      m || { id, frei: true, dabei: kader().filter(p => zusage(id, p.id)?.status === "ja").map(p => p.id) }, o => DB.put("mitfahrer", o));
  },
  gruppe(id) {
    const g = id || neuId(6), drin = kader().filter(p => (p.gruppen || []).includes(g)).map(p => p.id);
    formular(id ? "Gruppe bearbeiten" : "Neue Gruppe", [{ id: "name", name: "Name", typ: "text", pflicht: true }, { id: "p", name: "Mitglieder", typ: "multi", optionen: spielerOpt() }], { name: S.team.gruppen[g] || "", p: drin }, async o => {
      await DB.team({ gruppen: { ...S.team.gruppen, [g]: o.name } });
      for (const p of kader()) { const war = drin.includes(p.id), ist = o.p.includes(p.id); if (war !== ist) await DB.put("spieler", { ...p, gruppen: ist ? [...(p.gruppen || []), g] : p.gruppen.filter(x => x !== g) }); }
    }, id ? async () => { const { [g]: _, ...r } = S.team.gruppen; for (const p of L("spieler").filter(p => (p.gruppen || []).includes(g))) await DB.put("spieler", { ...p, gruppen: p.gruppen.filter(x => x !== g) }); await DB.team({ gruppen: r }); if (S.grp === g) S.grp = ""; zeige(); } : null);
  },
  teilen(id) { const t = finde("termine", id); return teile(`${t.art}: ${t.titel}\n${dat(t.datum)}, ${t.zeit} Uhr${t.treff ? `, Treffpunkt ${t.treff} Uhr` : ""}${t.ort ? "\n" + t.ort : ""}\nBitte in der App zu- oder absagen.`); },
  ics(id) {
    const t = finde("termine", id), e = s => String(s || "").replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n"), z = t.datum.replace(/-/g, "") + "T" + t.zeit.replace(":", "") + "00";
    const s = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Darts Team//DE", "BEGIN:VEVENT", "UID:" + t.id + "@dartsteam", "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d+/g, ""), "DTSTART:" + z, "DURATION:PT3H", "SUMMARY:" + e(t.art + ": " + t.titel), "LOCATION:" + e(t.ort), "DESCRIPTION:" + e(t.notiz), "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([s], { type: "text/calendar" })); a.download = "termin.ics"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  },
  spielerNeu() { formular("Mitglied ohne Konto", [...CONFIG.felder.spieler, { id: "gruppen", name: "Gruppen", typ: "multi", optionen: gruppen() }], { gruppen: S.grp ? [S.grp] : [] }, o => DB.put("spieler", { ...o, id: neuId() })); },
  spielerEdit(id) {
    const f = [...CONFIG.felder.spieler], konto = !!S.team.members[id];
    if (leitung()) f.push({ id: "gruppen", name: "Gruppen", typ: "multi", optionen: gruppen() }, { id: "eltern", name: "Eltern, die für diesen Spieler zusagen dürfen", typ: "multi", optionen: Object.keys(S.team.members).filter(u => u !== id).map(u => [u, pname(u)]) });
    formular("Profil", f, finde("spieler", id), o => DB.put("spieler", o), leitung() && !konto ? async () => { await DB.put("spieler", { ...finde("spieler", id), weg: true }); gehe("kader"); } : null);
  },
  katalog(id) { formular("Strafenkatalog", [{ id: "text", name: "Vergehen", typ: "text", pflicht: true }, { id: "betrag", name: "Betrag in Euro", typ: "number", step: .01, pflicht: true }], finde("katalog", id) || { id: neuId() }, o => DB.put("katalog", o), id ? () => DB.del("katalog", id) : null); },
  strafe() {
    if (!L("katalog").length) return toast("Bitte zuerst den Strafenkatalog füllen.");
    formular("Strafe geben", [{ id: "pids", name: "Wer?", typ: "multi", optionen: spielerOpt() }, { id: "k", name: "Wofür?", typ: "select", pflicht: true, optionen: L("katalog").map(k => [k.id, `${k.text} (${eur(k.betrag)})`]) }], {}, async o => { const k = finde("katalog", o.k); if (!o.pids.length) return toast("Kein Spieler ausgewählt."); for (const pid of o.pids) await DB.put("buchungen", { id: neuId(), art: "strafe", pid, text: k.text, betrag: k.betrag, datum: heute(), bezahlt: false }); toast("Strafe eingetragen"); });
  },
  beitrag() { formular("Beitrag für alle", [{ id: "text", name: "Bezeichnung", typ: "text", pflicht: true }, { id: "betrag", name: "Betrag pro Spieler", typ: "number", step: .01, pflicht: true }], { text: "Monatsbeitrag" }, async o => { for (const p of kader()) await DB.put("buchungen", { ...o, id: neuId(), art: "beitrag", pid: p.id, datum: heute(), bezahlt: false }); toast("Beitrag eingetragen"); }); },
  buchung(id) { formular("Buchung", [{ id: "art", name: "Art", typ: "select", pflicht: true, optionen: [["einnahme", "Einnahme"], ["ausgabe", "Ausgabe"], ["strafe", "Strafe"], ["beitrag", "Beitrag"]] }, { id: "text", name: "Wofür?", typ: "text", pflicht: true }, { id: "betrag", name: "Betrag in Euro", typ: "number", step: .01, pflicht: true }, { id: "pid", name: "Spieler (bei Strafe oder Beitrag)", typ: "select", optionen: spielerOpt() }, { id: "datum", name: "Datum", typ: "date", pflicht: true }, { id: "bezahlt", name: "Bezahlt (nur bei Strafe oder Beitrag)", typ: "check" }], finde("buchungen", id) || { id: neuId(), datum: heute() }, o => { if (["strafe", "beitrag"].includes(o.art) && !o.pid) return toast("Nicht gespeichert: Bitte einen Spieler wählen."); return DB.put("buchungen", o); }, id ? () => DB.del("buchungen", id) : null); },
  bezahlt(id) { const o = L("buchungen").filter(b => b.pid === id && !b.bezahlt && ["strafe", "beitrag"].includes(b.art)); formular(pname(id) + ": bezahlt?", [{ id: "x", name: "Diese Beträge sind bezahlt", typ: "multi", optionen: o.map(b => [b.id, `${b.text}, ${eur(b.betrag)}`]) }], { x: o.map(b => b.id) }, async r => { for (const b of o) if (r.x.includes(b.id)) await DB.put("buchungen", { ...b, bezahlt: true }); }); },
  nachricht() { formular("Nachricht schreiben", [FUER(true), { id: "text", name: "Text", typ: "textarea", pflicht: true }], {}, o => DB.put("nachrichten", { ...o, id: neuId(), uid: S.ich.uid, zeit: Date.now() })); },
  nachrichtWeg(id) { formular("Nachricht löschen", [], {}, null, () => DB.del("nachrichten", id)); },
  umfrage() { formular("Neue Umfrage", [FUER(leitung()), { id: "frage", name: "Frage", typ: "text", pflicht: true }, { id: "opt", name: "Antworten, eine pro Zeile", typ: "textarea", pflicht: true }, { id: "bis", name: "Endet am", typ: "date" }, { id: "mehrfach", name: "Mehrere Antworten erlauben", typ: "check" }], { fuer: fuerStart() }, ({ opt, ...o }) => { if (!fuerOk(o)) return; const optionen = opt.split("\n").map(x => x.trim()).filter(Boolean); if (optionen.length < 2) return toast("Nicht gespeichert: Es braucht mindestens zwei Antworten."); return DB.put("umfragen", { ...o, optionen, id: neuId(), zeit: Date.now() }); }); },
  umfrageWeg(id) { formular("Umfrage löschen", [], {}, null, async () => { for (const s of L("stimmen").filter(s => s.umfrage === id)) await DB.del("stimmen", s.id); await DB.del("umfragen", id); }); },
  stimme(x) { const [umfrage, n] = x.split("|"), i = +n, u = finde("umfragen", umfrage), id = umfrage + "_" + S.ich.uid, my = finde("stimmen", id)?.wahl || []; const wahl = my.includes(i) ? my.filter(y => y !== i) : u.mehrfach ? [...my, i] : [i]; return DB.put("stimmen", { id, umfrage, uid: S.ich.uid, wahl }); },
  aufgabe(id) { formular("Aufgabe", [FUER(leitung()), { id: "text", name: "Was ist zu tun?", typ: "text", pflicht: true }, { id: "wer", name: "Wer?", typ: "select", optionen: spielerOpt() }, { id: "bis", name: "Bis wann?", typ: "date" }], finde("aufgaben", id) || { id: neuId(), fertig: false, fuer: fuerStart() }, o => fuerOk(o) && DB.put("aufgaben", o), id ? () => DB.del("aufgaben", id) : null); },
  aufgabeNimm: id => DB.put("aufgaben", { ...finde("aufgaben", id), wer: S.ich.uid }),
  aufgabeOk: id => DB.put("aufgaben", { ...finde("aufgaben", id), fertig: !finde("aufgaben", id).fertig }),
  tabelle(x) { const [id, gruppe] = x.split("|"); formular("Tabelle", CONFIG.felder.tabelle, finde("tabelle", id) || { id: neuId(), gruppe, saison: S.team.saison }, o => DB.put("tabelle", o), id ? () => DB.del("tabelle", id) : null); },
  einladen: () => teile(`Komm in unsere Dart-App „${S.team.name}“. Vereins-Code: ${S.team.id}`, location.href.split(/[?#]/)[0] + "?code=" + S.team.id),
  rolle(u) {
    const letzter = S.team.members[u] === "vorstand" && Object.values(S.team.members).filter(r => r === "vorstand").length < 2;
    if (letzter) return toast("Es muss einen Vorstand geben. Bitte erst einen zweiten ernennen.");
    formular("Rolle von " + pname(u), [{ id: "r", name: "Rolle", typ: "select", pflicht: true, optionen: Object.entries(ROLLEN).filter(([k]) => vorstand() || !["vorstand", "abteilungsleiter"].includes(k)) }, { id: "g", name: "Nur für Mannschaftsverantwortliche: welche Mannschaft?", typ: "multi", optionen: gruppen() }], { r: S.team.members[u], g: S.team.leitet?.[u] || [] }, o => { if (o.r === "mannschaft" && !o.g.length) return toast("Nicht gespeichert: Bitte eine Mannschaft ankreuzen."); return DB.rolle(u, o.r, o.r === "mannschaft" ? o.g : []); }, u !== S.ich.uid ? async () => { const p = finde("spieler", u); if (p) await DB.put("spieler", { ...p, weg: true }); await DB.rolle(u, null); } : null);
  },
  saison: s => { S.saison = s; toast("Saison " + s); zeige(); },
  saisonNeu() { const j = parseInt(S.team.saison) + 1; formular("Neue Saison", [{ id: "s", name: "Name der Saison", typ: "text", pflicht: true }], { s: `${j}/${String(j + 1).slice(2)}` }, async o => { if (S.team.saisons.includes(o.s)) return toast("Diese Saison gibt es schon."); await DB.team({ saison: o.s, saisons: [...S.team.saisons, o.s] }); S.saison = null; zeige(); }); },
  teamname() { formular("Verein umbenennen", [{ id: "name", name: "Name", typ: "text", pflicht: true }], { name: S.team.name }, o => DB.team({ name: o.name })); },
  zuruecksetzen() { formular("Testdaten zurücksetzen", [], {}, null, () => { try { localStorage.removeItem("dartsteam2"); } catch {} leeren(); S.saison = null; Lokal.start(); gehe("start"); }); },
  wechsel: id => { DB.oeffne(id); gehe("start"); },
  weiteres: () => { S.wahl = true; zeige(); }, wahlZu: () => { S.wahl = false; zeige(); },
  abmelden: () => { S.wahl = false; S.seite = "start"; return firebase.auth().signOut(); },
  verlassen() {
    if (vorstand() && Object.values(S.team.members).filter(r => r === "vorstand").length < 2) return toast("Bitte erst einen zweiten Vorstand ernennen.");
    formular("Verein verlassen", [], {}, null, async () => { const id = S.team.id, p = finde("spieler", S.ich.uid); if (p) await DB.put("spieler", { ...p, weg: true }); await DB.merke(id, false); await DB.austritt(); S.teams = S.teams.filter(t => t !== id); gehe("start"); if (S.teams[0]) DB.oeffne(S.teams[0]); });
  },
  partieNeu() {
    const o = [...spielerOpt(), ["gast", "Gast"]];
    formular("Neue Partie", [{ id: "a", name: "Spieler 1 (beginnt)", typ: "select", pflicht: true, optionen: o }, { id: "b", name: "Spieler 2", typ: "select", pflicht: true, optionen: o }, { id: "gast", name: "Name des Gasts", typ: "text" }, { id: "modus", name: "Spiel", typ: "select", pflicht: true, optionen: ["501", "301", "701"] }, { id: "ziel", name: "Legs zum Sieg", typ: "number", step: 1, min: 1, pflicht: true }, { id: "dout", name: "Double Out", typ: "check" }], { a: S.ich.uid, b: "gast", ziel: 3, dout: true }, w => {
      if (w.a === w.b) return toast("Bitte zwei verschiedene Spieler wählen.");
      const p = x => x === "gast" ? { pid: "", name: w.gast || "Gast" } : { pid: x, name: pname(x) };
      S.partie = { p: [p(w.a), p(w.b)], modus: +w.modus, ziel: w.ziel, dout: w.dout, legs: [{ seq: [], sieger: -1 }] }; partieStand();
    });
  },
  ziffer: n => { if (S.partie.ein.length < 3) S.partie.ein = String(+(S.partie.ein + n)); zeige(); },
  loesch: () => { S.partie.ein = S.partie.ein.slice(0, -1); zeige(); },
  dd: n => { S.partie.dd = +n; zeige(); }, nd: n => { S.partie.nd = +n; zeige(); },
  wurf: () => S.partie.ein === "" ? toast("Bitte Punkte eingeben.") : wurf(+S.partie.ein), ueber: () => wurf(0, true), finish: () => wurf(rest(S.partie, dran(S.partie))),
  undo() { const g = S.partie; if (!g.legs.at(-1).seq.length && g.legs.length > 1) g.legs.pop(); const l = g.legs.at(-1); l.seq.pop(); l.sieger = -1; partieStand(); },
  async partieSpeichern() { const { ein, dd, nd, ...g } = S.partie; await DB.put("partien", { ...g, id: neuId(), saison: S.team.saison, zeit: Date.now() }); S.partie = null; partieStand(); toast("Partie gespeichert"); gehe("statistik"); },
  abbruch() { formular("Partie abbrechen", [], {}, null, () => { S.partie = null; partieStand(); }); },
  partieWeg(id) { formular("Partie löschen", [], {}, null, () => DB.del("partien", id)); }
};

/* ---------- Anmeldung ---------- */
function anmeldung() {
  if (!S.ich) return `<div class="karte"><h2>Anmelden</h2><form id="login"><label>Name (nur beim Registrieren)<input name="name" autocomplete="name"></label><label>E-Mail<input name="mail" type="email" required autocomplete="email"></label><label>Passwort<input name="pw" type="password" minlength="6" required autocomplete="current-password"></label><button class="pri voll" value="an">Anmelden</button><div class="akt"><button value="neu">Registrieren</button><button value="pw" formnovalidate>Passwort vergessen</button></div></form></div>`;
  return `<div class="karte"><h2>Verein beitreten</h2><form id="bei"><label>Vereins-Code<input name="code" required autocapitalize="none" value="${esc(new URLSearchParams(location.search).get("code"))}"></label><button class="pri voll">Beitreten</button></form></div><div class="karte"><h2>Neuen Verein anlegen</h2><form id="neu"><label>Name, zum Beispiel Dart-Abteilung<input name="name" required></label><button class="voll">Verein anlegen</button></form></div>${S.team ? knopf("wahlZu", "Zurück", "", "voll") : knopf("abmelden", "Abmelden", "", "voll")}`;
}
document.addEventListener("submit", async e => {
  const f = e.target; if (!["login", "bei", "neu"].includes(f.id)) return; e.preventDefault();
  const w = Object.fromEntries(new FormData(f));
  try {
    if (f.id === "bei") { await DB.beitritt(w.code.trim().toLowerCase()); S.wahl = false; gehe("start"); }
    if (f.id === "neu") { await DB.neu(w.name.trim()); S.wahl = false; gehe("start"); }
    if (f.id === "login") {
      const a = firebase.auth(), was = e.submitter?.value;
      if (was === "pw") { if (!w.mail) return toast("Bitte oben die E-Mail eintragen."); await a.sendPasswordResetEmail(w.mail); toast("E-Mail zum Zurücksetzen ist unterwegs."); }
      else if (was === "neu") { if (!w.name.trim()) return toast("Bitte auch den Namen eintragen."); const r = await a.createUserWithEmailAndPassword(w.mail, w.pw); await r.user.updateProfile({ displayName: w.name.trim() }); if (S.ich) S.ich.name = w.name.trim(); }
      else await a.signInWithEmailAndPassword(w.mail, w.pw);
    }
  } catch (x) { fehler(x); }
});

/* ---------- Anzeige ---------- */
const TITEL = { start: "", termine: "Termine", spiel: "Spiel", kasse: "Mannschaftskasse", mehr: "Mehr", kader: "Mitglieder", gruppen: "Gruppen", statistik: "Statistik", nachrichten: "Nachrichten", umfragen: "Umfragen", aufgaben: "Aufgaben", tabelle: "Tabelle", team: "Verein" };
const NAV = [["start", "Start", "M3 11l9-8 9 8v10h-6v-6H9v6H3z"], ["termine", "Termine", "M4 5h16v16H4zM4 10h16M8 2v5M16 2v5"], ["spiel", "Spiel", "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01"], ["kasse", "Kasse", "M3 6h18v13H3zM3 10h18M16 15h2"], ["mehr", "Mehr", "M4 6h16M4 12h16M4 18h16"]];
function gehe(s, id = null) { Object.assign(S, { seite: s, id, tab: "" }); zeige(); scrollTo(0, 0); }
function zeige() {
  const drin = S.team && !S.wahl, haupt = NAV.some(n => n[0] === S.seite);
  const t = !drin ? CONFIG.appName : S.seite === "termin" ? finde("termine", S.id)?.titel || "Termin" : S.seite === "spieler" ? finde("spieler", S.id)?.name || "Spieler" : TITEL[S.seite] || S.team.name;
  $("#kopf").innerHTML = `${drin && !haupt ? `<button data-a="zurueck">‹ Zurück</button>` : ""}<h1>${esc(t)}${drin && S.seite === "start" ? `<small>Saison ${esc(saison())}${online ? "" : ", Testmodus"}</small>` : ""}</h1>${drin && S.seite === "start" && vorstand() ? `<button data-a="teamname">Name ändern</button>` : ""}`;
  $("#app").innerHTML = drin ? SEITEN[S.seite]() : anmeldung();
  const akt = haupt ? S.seite : S.seite === "termin" ? "termine" : "mehr";
  $("#nav").innerHTML = drin ? NAV.map(([k, n, d]) => `<button data-a="gehe" data-id="${k}" class="${k === akt ? "an" : ""}" ${k === akt ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join("") : "";
}
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-a]"); if (!b || !A[b.dataset.a]) return;
  try { await A[b.dataset.a](b.dataset.id); } catch (x) { fehler(x); }
});

DB = online ? Feuer : Lokal;
$("#app").innerHTML = `<div class="karte leer">Wird geladen …</div>`;
Promise.resolve().then(() => DB.start()).catch(fehler);
