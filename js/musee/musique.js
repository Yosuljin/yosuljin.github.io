// The museum's music (D170 (d) 441 to 459).
import { SALLES, GRAPHE } from "./batiment.js?v=20261103-r1";
import { voisinesDe } from "./acoustique.js?v=20261103-r1";
import { sourceDePorte, panDe, passeBasPorte, versLaTete } from "./emetteurs.js?v=20261103-r1";

export const BASE = new URL("../../audio/sonde.opus", import.meta.url).href.replace(/sonde\.opus$/, "");      // the folder of the files (the test file names it, so the checks see it)
export const FORMATS = Object.freeze(["opus", "m4a", "mp3"]);
const PERIODE_MS = 250, PRECISION = 0.06;
const SILENCE_DEBUT_S = 30, APRES_VOIX_S = [3, 6], ARRIVEE_APRES_S = 2, ARRIVEE_ENTRE_S = 20, ARRIVEE_VALIDE_S = 40;
const DUCK_DB = -8, DUCK_ATTAQUE_S = 0.35, DUCK_RELACHE_S = 1.8;
const ARRET_S = 90, ARRET_FONDU_S = 20, ARRET_RETOUR_S = 8, VITESSE_ARRET = 0.05;
const LIVRE_FONDU_S = 1.5, LIVRE_RETOUR_S = 6, FILM_FONDU_S = 2, FILM_RETOUR_S = 4, RETOUR_FONDU_S = 0.5;
const PORTE_ASSOMBRIR_S = 8, NAPPE_AVANCE_S = 2, LIBERATION_S = 10, VITESSE_MARCHE = 0.35, HABITEE_S = 8, SAUT_M = 0.6;
const FUITE_DB = -20, FUITE_ARRET_S = 3, FUITE_ENTRE_S = 20, APPROCHE_M = 8, OCTETS_MAX = 8e6, ESSAIS_MAX = 3;
// A request or a decode that does not answer is given up after its time and counts as a failure;
const DELAI_REQUETE_S = 15, DELAI_DECODAGE_S = 10, REPRISES_S = [5, 30, 120], INIT_REPRISE_S = 60, SUIVANT_ABANDON_S = 20, EVITE_S = 60;
class Delai extends Error {}
// the decoded music's own share of the memory (bytes, floats at the context's rate, 48 kHz when …
const MEMOIRE_MAX = { 2: 13e6, 3: 26e6 };
const REPOS_DEFAUT = [20, 45], PART_DEFAUT = 0.15, FAMILLE_DE_GENRE = { transit: "sas", exterieur: "dehors" };
const lin = db => Math.pow(10, db / 20);
const fini = Number.isFinite;

/** The range of a looped bed in the decoded buffer, in seconds: */
export function boucleDe(entree, sr = 48000) {
  const b = entree && entree.boucle;
  if (!b || !(b.fin > b.debut) || !(sr > 0)) return null;
  return { loopStart: b.debut / sr, loopEnd: b.fin / sr };
}

/** The manifest as the engine reads it, or null when it is not one. */
export function lireManifeste(m) {
  if (!m || typeof m !== "object" || !Array.isArray(m.fichiers)) return null;
  const bloc = m.musique && typeof m.musique === "object" ? m.musique : {}, lieux = bloc.lieux && typeof bloc.lieux === "object" ? bloc.lieux : {};
  const familles = new Map();
  for (const f of m.fichiers) {
    const r = /^musique\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(f && f.id);
    if (!r || !(f.duree_s > 0) || !(f.gain_lecture > 0) || !f.tailles || typeof f.tailles !== "object") continue;
    if (!familles.has(r[1])) familles.set(r[1], { nom: r[1], phrases: new Map() });
    familles.get(r[1]).phrases.set(r[2], { id: f.id, nom: r[2], duree: f.duree_s, gain: f.gain_lecture, tailles: f.tailles, canaux: f.canaux || 2 });
  }
  for (const [nom, F] of familles) {
    const b = lieux[nom] || {}, ids = [...F.phrases.keys()];
    F.repos = Array.isArray(b.repos_s) && b.repos_s.length === 2 && b.repos_s[0] >= 0 && b.repos_s[1] >= b.repos_s[0] ? b.repos_s : REPOS_DEFAUT;
    F.part = fini(b.part_de_temps_max) && b.part_de_temps_max >= 0 && b.part_de_temps_max <= 1 ? b.part_de_temps_max : PART_DEFAUT;
    F.roles = b.roles && typeof b.roles === "object" ? b.roles : {};
    F.arrivee = F.phrases.has(b.arrivee) ? b.arrivee : F.phrases.has("arrivee") ? "arrivee" : ids[0];
    // the cycle never holds the arrival again:
    F.cycle = (Array.isArray(b.cycle) ? b.cycle : ids.map(i => [i])).map(s => (Array.isArray(s) ? s : [s]).filter(i => F.phrases.has(i) && i !== F.arrivee)).filter(s => s.length);
    F.nappe = ids.find(i => F.roles[i] === "pedale") || null;
    F.fuites = !!b.fuites; F.pleine = !!b.pleine;
  }
  return { sr: m.sr || 48000, familles, salles: bloc.salles && typeof bloc.salles === "object" ? bloc.salles : {}, genres: bloc.genres && typeof bloc.genres === "object" ? bloc.genres : {} };
}

/** The first format a context decodes, from three tiny test files (browsers' tables of support … */
export async function sonder({ decoder, fetch: chercher, base = BASE, ext = FORMATS }) {
  for (const e of ext) {
    try {
      const r = await chercher(base + "sonde." + e);
      if (!r || !r.ok) continue;
      const b = await decoder(await r.arrayBuffer());
      if (b && b.duration > 0) return e;
    } catch { /* this format does not decode here */ }
  }
  return null;
}

/** The layer. */
export function creerMusique({ sortie, ctx: ctxDe, ouvert = () => true, son = null, hasard = Math.random, horloge = null, palier = 3, saveData = false, fetch: chercher = null,
  decoder = null, manifeste = null, base = BASE, minuterie = undefined, plan = null, essais = false } = {}) {
  if (typeof sortie !== "function" || !(palier >= 2) || saveData) return null;
  const sallesPlan = (plan && plan.salles) || SALLES, trouver = chercher || (typeof fetch === "function" ? ((u, o) => fetch(u, o)) : null);
  if (!trouver) return null;
  const MAX = palier >= 3 ? 2 : 1, MEMOIRE = MEMOIRE_MAX[palier >= 3 ? 3 : 2];
  let ferme = false, fautes = 0, pret = false, ext = null, man = null, init = null, cur = null, coupe = false;
  let salleId = null, F = null, cam = null, camPrec = null, vitesse = 0, marcheDepuis = null;
  let debutVisite = null, dernierMouvement = null, voixAu = -Infinity, gapVoix = 0, gestesEtat = { assis: null, livre: false }, filmOn = false;
  let efface = false, retourApres = -Infinity, fondCible = 1, fondFin = 0, duckCible = false, ouvertAvant = false;
  let arrivee = false, seuilT = -Infinity, dernierDebut = -Infinity, suivant = null, derniereFuiteT = -Infinity, derniereFuiteDe = null;
  const vivants = new Map(), enCours = new Map(), octets = new Map(), absents = new Set(), echecs = new Map(), etats = new Map(), jouees = [], journal = [];
  let octetsNb = 0, timer = null, initEssais = 0, initReprise = Infinity, reseauKO = false;
  const preparesOctets = new Set(), vusT = new Map(), pannes = new Map(), evites = new Map(), attentes = new Set();
  const peutCharger = () => (son ? son() : ouvert());
  const maintenant = () => (horloge ? horloge() : (cur && cur.ctx.currentTime) || (ctxDe && ctxDe() && ctxDe().currentTime) || 0);
  // ----- what does not answer: given up on the audio clock, beat by beat (corps), never on a timer of its own
  function avecDelai(promesse, limite, annuler) {
    return new Promise((ok, ko) => {
      const a = { fin: maintenant() + limite, fini: false };
      const clore = f => v => { if (a.fini) return; a.fini = true; attentes.delete(a); f(v); };
      a.delai = () => { if (annuler) try { annuler(); } catch { /* none */ } clore(ko)(new Delai("delai")); };
      attentes.add(a);
      promesse.then(clore(ok), clore(ko));
    });
  }
  /** One request, under its time: */
  function recuperer(url, corps) {
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    return avecDelai((async () => {
      const r = await trouver(url, ac ? { signal: ac.signal } : undefined);
      if (!r || !r.ok) return { ok: false, status: r && r.status };
      return { ok: true, valeur: corps === "json" ? await r.json() : await r.arrayBuffer() };
    })(), DELAI_REQUETE_S, ac && (() => ac.abort()));
  }
  const attente = id => { const p = pannes.get(id); return !!p && maintenant() < p.jusqua; };
  const panne = id => { const p = pannes.get(id) || { n: 0 }; p.n++; p.jusqua = maintenant() + REPRISES_S[Math.min(p.n, REPRISES_S.length) - 1]; pannes.set(id, p); };
  const indisponible = id => absents.has(id) || attente(id) || (evites.get(id) || -Infinity) > maintenant();
  const decode = async ab => (decoder ? decoder(ab) : (() => { const c = (cur && cur.ctx) || ctxDe(); return c.decodeAudioData(ab); })());
  const faute = () => { if (++fautes >= 3) fermer(); };
  const etatDe = nom => { let e = etats.get(nom); if (!e) etats.set(nom, e = { fin: -Infinity, espace: 0, prochain: -Infinity, idx: 0 }); return e; };

  // ----- the rooms of the plan and their compositions
  const genreDe = id => (sallesPlan.find(s => s.id === id) || {}).genre;
  function familleDe(id) {
    if (!man || !id) return null;
    const dit = man.salles;
    const nom = Object.prototype.hasOwnProperty.call(dit, id) ? dit[id] : man.familles.has(id) ? id : (man.genres[genreDe(id)] ?? FAMILLE_DE_GENRE[genreDe(id)]);
    const f = nom && man.familles.get(nom);
    return f && f.phrases.size && f.part > 0 ? f : null;
  }

  // ----- the files: bytes (kept a while, compressed), decoded phrases (never more than MAX alive)
  const enVol = new Map();
  function octetsDe(id, p) {
    if (octets.has(id)) return Promise.resolve(octets.get(id));
    if (absents.has(id) || !p.tailles[ext]) { absents.add(id); return Promise.resolve(null); }
    if (attente(id)) return Promise.resolve(null);              // a fault, a while ago: not before its rest is over
    if (enVol.has(id)) return enVol.get(id);
    const pr = (async () => {
      try {
        const r = await recuperer(base + id + "." + ext, "octets");
        if (!r.ok) { if (r.status >= 500 || r.status === 429) panne(id); else absents.add(id); return null; }              // a missing file (404): the room goes on without it, for good
        const ab = r.valeur;
        octets.set(id, ab); octetsNb += ab.byteLength; pannes.delete(id);
        for (const k of octets.keys()) { if (octetsNb <= OCTETS_MAX) break; if (k !== id) { octetsNb -= octets.get(k).byteLength; octets.delete(k); } }
        return ab;
      } catch { panne(id); return null; } finally { enVol.delete(id); }              // the network fell or did not answer: tried again after 5 s, 30 s, then every 120 s
    })();
    enVol.set(id, pr);
    return pr;
  }
  const phraseDe = id => { const r = /^musique\/([^/]+)\/(.+)$/.exec(id); return r && man.familles.get(r[1]) && man.familles.get(r[1]).phrases.get(r[2]); };
  function demander(id) {
    const p = phraseDe(id);
    if (!p || !ext || !man) return Promise.resolve(null);
    if (vivants.get(id)) return Promise.resolve(vivants.get(id));
    if (enCours.has(id)) return enCours.get(id);
    const taux = (ctxDe && ctxDe() && ctxDe().sampleRate) || 48000, poids = q => q.duree * taux * q.canaux * 4;
    if (attente(id)) return Promise.resolve(null);
    let deja = 0; for (const k of vivants.keys()) deja += poids(phraseDe(k) || { duree: 0, canaux: 0 });
    if (!vivants.has(id) && deja + poids(p) > MEMOIRE) return Promise.resolve(null);        // too heavy for what is already decoded: this phrase waits, or never comes
    const t = (async () => {
      try {
        const ab = await octetsDe(id, p);
        if (!ab || ferme) return null;
        if (!vivants.has(id)) { if (vivants.size >= MAX) return null; vivants.set(id, null); }
        const b = await avecDelai(decode(ab.slice(0)), DELAI_DECODAGE_S);
        if (!vivants.has(id) || ferme) return null;
        vivants.set(id, b);
        return b;
      } catch (e) {
        vivants.delete(id);
        if (e instanceof Delai) panne(id);              // a decode that does not answer: a fault of the machine, spaced like the network's
        else {
          if (octets.has(id)) { octetsNb -= octets.get(id).byteLength; octets.delete(id); }          // a file that does not decode: three tries, then the room goes on without it
          if ((echecs.set(id, (echecs.get(id) || 0) + 1).get(id)) >= ESSAIS_MAX) absents.add(id);
        }
        return null;
      } finally { enCours.delete(id); }
    })();
    enCours.set(id, t);
    return t;
  }
  const liberer = id => { vivants.delete(id); };
  /** The files the music wants close: */
  function souhaits() {
    if (!F) return [];
    const voulus = [F.phrases.get(F.arrivee)];
    if (cam) for (const p of GRAPHE.portes) {
      const autre = p.de === salleId ? p.vers : p.vers === salleId ? p.de : null, G = autre && familleDe(autre);
      if (G && G !== F && Math.hypot(p.mx - cam.x, p.mz - cam.z) < APPROCHE_M) voulus.push(G.phrases.get(G.arrivee), G.phrases.get(G.cycle.length ? G.cycle[0][0] : G.arrivee));
    }
    if (dernierDebut > -Infinity) {
      for (const n of F.cycle.flat()) voulus.push(F.phrases.get(n));
      if (F.fuites) for (const s of voisinesDe(salleId)) { const G = familleDe(s); if (G && G !== F) voulus.push(G.phrases.get(G.arrivee)); }
    }
    return voulus.filter(Boolean);
  }
  /** One file's bytes at a time, never past 6 Mo; */
  function precharger(t) {
    const voulus = souhaits(), ids = new Set(voulus.map(p => p.id));
    for (const id of ids) vusT.set(id, t);
    for (const [id, ab] of [...octets]) if (!ids.has(id) && t - (vusT.get(id) ?? -Infinity) > LIBERATION_S) { octetsNb -= ab.byteLength; octets.delete(id); }
    if (!ouvert() || octetsNb > OCTETS_MAX * 0.75) return;
    for (const p of voulus) if (!octets.has(p.id) && !indisponible(p.id) && !enCours.has(p.id) && !preparesOctets.has(p.id)) { preparesOctets.add(p.id); octetsDe(p.id, p).finally(() => preparesOctets.delete(p.id)); return; }
  }

  // ----- the graph: phrases -> duck (AlmaS speaking) -> fond (fades of the book, the film, stillness) -> the Musique bar
  function brancher() {
    const s = sortie();
    if (!s || !s.ctx || s.ctx.state === "closed") return null;
    if (!cur || cur.ctx !== s.ctx || cur.noeud !== s.noeud) {
      arreter(0.02);
      const duck = s.ctx.createGain(), fond = s.ctx.createGain();
      duck.connect(fond); fond.connect(s.noeud);
      cur = { ctx: s.ctx, noeud: s.noeud, duck, fond }; fondCible = 1; duckCible = false;
    }
    return cur;
  }
  function jouer(p, buf, { au, fuite = null, niveau = 1, role = "phrase" }) {
    const { ctx, duck } = cur, fin = au + buf.duration, g = ctx.createGain(), bas = ctx.createBiquadFilter(), src = ctx.createBufferSource();
    const gain = p.gain * niveau;
    src.buffer = buf; bas.type = "lowpass"; bas.frequency.value = fuite ? fuite.bas : 22000;
    g.gain.setValueAtTime(0, au); g.gain.linearRampToValueAtTime(gain, au + 0.03);
    g.gain.setValueAtTime(gain, Math.max(au + 0.03, fin - 0.06)); g.gain.linearRampToValueAtTime(0, fin);
    src.connect(g); g.connect(bas);
    let pan = null;
    if (fuite && typeof ctx.createStereoPanner === "function") { pan = ctx.createStereoPanner(); pan.pan.value = fuite.pan; bas.connect(pan); pan.connect(duck); } else bas.connect(duck);
    const rec = { id: p.id, nom: p.nom, role, src, g, bas, pan, buf, gain, au, fin, ctx, fini: false, avant: null };
    src.onended = () => finir(rec);
    src.start(au); src.stop(fin + 0.05);
    jouees.push(rec);
    journal.push({ id: p.id, role, au, fin, famille: F && F.nom });
    if (journal.length > 400) journal.shift();
    return rec;
  }
  function finir(rec) {
    if (rec.fini) return;
    rec.fini = true;
    const i = jouees.indexOf(rec); if (i >= 0) jouees.splice(i, 1);
    for (const n of [rec.src, rec.g, rec.bas, rec.pan]) if (n) try { n.disconnect(); } catch { /* unplugged */ }
    liberer(rec.id);
  }
  /** A phrase goes out in `s` seconds (a gain ramp from where it is), then its source is stopped. */
  function estomper(rec, s, assombrir = false) {
    if (rec.fini) return;
    const t = rec.ctx.currentTime, p = rec.g.gain, v = p.value;
    try {
      p.cancelScheduledValues(t); p.setValueAtTime(v, t); p.linearRampToValueAtTime(0, t + s);
      if (assombrir) { rec.bas.frequency.cancelScheduledValues(t); rec.bas.frequency.setValueAtTime(rec.bas.frequency.value, t); rec.bas.frequency.exponentialRampToValueAtTime(700, t + s); }
      rec.src.stop(t + s + 0.03);
    } catch { /* already over */ }
    rec.fin = Math.min(rec.fin, t + s + 0.03);
  }
  function arreter(s) { for (const r of [...jouees]) estomper(r, s); }
  /** A phrase put on the clock (the pedal 2 s ahead of it) that has not begun when the visitor's … */
  function annuler(r) {
    try { r.src.stop(); } catch { /* already over */ }
    const i = journal.findIndex(j => j.id === r.id && j.au === r.au); if (i >= 0) journal.splice(i, 1);
    if (r.avant) { dernierDebut = r.avant.dernierDebut; arrivee = r.avant.arrivee; Object.assign(etatDe(r.avant.nom), r.avant.e); }
    finir(r);
  }
  const phraseEnCours = () => jouees.some(r => r.role !== "nappe");

  // ----- what the visitor does (the museum tells, frame after frame)
  function entendre(c, nowMs, peut, voix, gestes) {
    if (ferme) return;
    const t = maintenant();
    if (c && fini(c.x) && fini(c.z)) {
      const dt = camPrec ? (nowMs - camPrec.nowMs) / 1000 : 0, d = camPrec ? Math.hypot(c.x - camPrec.x, c.z - camPrec.z) : 0;
      const saut = d > SAUT_M;
      vitesse = saut ? 0 : dt > 0 ? d / dt : vitesse;
      if (saut || vitesse > VITESSE_ARRET) dernierMouvement = t;
      if (vitesse >= VITESSE_MARCHE && !saut) { if (marcheDepuis === null) marcheDepuis = t; } else if (vitesse < VITESSE_MARCHE * 0.6 || saut) marcheDepuis = null;
      camPrec = { x: c.x, z: c.z, nowMs }; cam = c;
    }
    if (peut && debutVisite === null) { debutVisite = t; dernierMouvement = t; }
    if (voix) {
      if (t - voixAu > 1) gapVoix = APRES_VOIX_S[0] + hasard() * (APRES_VOIX_S[1] - APRES_VOIX_S[0]);   // a new line of her voice: how long the music waits after it
      voixAu = t;
    }
    if (gestes) gerer(gestes);
  }
  function gerer(g) {
    const t = maintenant(), avant = gestesEtat;
    gestesEtat = { assis: g.assis || null, livre: !!g.livre };
    if (avant.livre && !gestesEtat.livre) retourApres = Math.max(retourApres, t + LIVRE_RETOUR_S);
    if (avant.assis !== gestesEtat.assis && F && F.pleine) recalculer(t);
    if (cur && avant.livre !== gestesEtat.livre) gererFond(t);      // the book goes out in 1.5 s from the frame that says it, not from the next beat
  }
  const pleine = () => gestesEtat.assis === "pc" && !!F && F.pleine;
  function salle(id) {
    if (ferme) return;
    const t = maintenant(), avant = F;
    salleId = id || null;
    F = familleDe(salleId);
    if (F === avant) return;
    seuilT = t;
    for (const r of jouees) estomper(r, r.role === "nappe" ? LIVRE_FONDU_S : PORTE_ASSOMBRIR_S, r.role !== "nappe");      // the phrase that was sounding ends in the dark
    if (suivant) { liberer(suivant.id); if (suivant.nappe) liberer(suivant.nappe); suivant = null; }
    arrivee = !!F; derniereFuiteDe = null;
    if (F) etatDe(F.nom).prochain = Math.max(etatDe(F.nom).prochain, t + F.repos[0]);
  }
  /** The film of Aether starts or stops: */
  function film(on) {
    const t = maintenant(), avant = filmOn;
    filmOn = !!on;
    if (avant && !filmOn) retourApres = Math.max(retourApres, t + FILM_RETOUR_S);
    if (cur && avant !== filmOn) gererFond(t);
  }

  // ----- the dice of the silences
  const partDe = () => (pleine() ? Math.min(0.6, F.part * 2) : F.part);
  const reposDe = () => (pleine() ? [F.repos[0] / 2, F.repos[1] / 2] : F.repos);
  /** After a phrase of `d` seconds ending at `fin`: */
  function planifier(fin, d) {
    const e = etatDe(F.nom), p = partDe(), [a, b] = reposDe();
    e.fin = fin; e.d = d; e.espace = d * (1 - p) / p; e.prochain = fin + Math.max(a + hasard() * (b - a), e.espace);
  }
  /** Sitting down at the PC (or getting up) changes the cap and the silences of the NEXT phrase: */
  function recalculer(t) {
    const e = etatDe(F.nom);
    if (phraseEnCours() || !Number.isFinite(e.fin)) return;
    const p = partDe(), [a, b] = reposDe();
    e.espace = e.d * (1 - p) / p; e.prochain = Math.min(e.prochain, Math.max(t, e.fin + Math.max(a + hasard() * (b - a), e.espace)));
  }
  function choisir() {
    const e = etatDe(F.nom);
    if (arrivee && !indisponible(F.phrases.get(F.arrivee).id)) return { nom: F.arrivee, arrivee: true };
    const n = F.cycle.length;
    for (let k = 0; k < n; k++) {
      const noms = F.cycle[(e.idx + k) % n].filter(x => !indisponible(F.phrases.get(x).id));
      if (!noms.length) continue;
      const nom = noms[Math.min(noms.length - 1, Math.floor(hasard() * noms.length))];
      e.idx = (e.idx + k + 1) % n;
      return { nom, arrivee: false };
    }
    return null;
  }

  // ----- the tick
  function eligible(t, pourArrivee) {
    const e = etatDe(F.nom);
    if (debutVisite === null || t < debutVisite + SILENCE_DEBUT_S || t < retourApres) return false;
    if (gestesEtat.livre || filmOn || efface || t < voixAu + gapVoix) return false;      // her voice goes on while voixAu moves; the wait after it is the draw of 3 to 6 s
    if (pourArrivee) return t >= seuilT + ARRIVEE_APRES_S && t >= dernierDebut + ARRIVEE_ENTRE_S && t >= e.fin + e.espace;
    return t >= e.prochain;
  }
  function gererFond(t) {
    const immobile = dernierMouvement !== null && t - dernierMouvement >= ARRET_S && !gestesEtat.assis;
    if (immobile !== efface) { efface = immobile; if (!efface) retourApres = Math.max(retourApres, t + ARRET_RETOUR_S); }
    const voulu = efface || gestesEtat.livre || filmOn ? 0 : 1;
    if (voulu !== fondCible) {
      const s = voulu === 1 ? RETOUR_FONDU_S : efface ? ARRET_FONDU_S : gestesEtat.livre ? LIVRE_FONDU_S : FILM_FONDU_S, p = cur.fond.gain, ct = cur.ctx.currentTime;
      p.cancelScheduledValues(ct); p.setValueAtTime(p.value, ct); p.linearRampToValueAtTime(voulu, ct + s);
      fondCible = voulu; fondFin = ct + s;
    }
    if (fondCible === 0 && cur.ctx.currentTime >= fondFin) for (const r of [...jouees]) estomper(r, 0.02);
    const dit = t - voixAu < 0.6;
    if (dit !== duckCible) {
      const p = cur.duck.gain, ct = cur.ctx.currentTime;
      p.cancelScheduledValues(ct); p.setValueAtTime(p.value, ct); p.setTargetAtTime(dit ? lin(DUCK_DB) : 1, ct, (dit ? DUCK_ATTAQUE_S : DUCK_RELACHE_S) / 3);
      duckCible = dit;
    }
  }
  function sonner(t) {
    const p = phraseDe(suivant.id);
    if (absents.has(p.id)) { suivant = null; return; }
    const avecNappe = MAX >= 2 && F.nappe && F.nappe !== suivant.nom && !suivant.sansNappe && !jouees.some(r => r.role === "nappe") && (pleine() || (marcheDepuis !== null && t - marcheDepuis >= HABITEE_S)) && !indisponible(F.phrases.get(F.nappe).id);
    const buf = vivants.get(p.id);
    if (suivant.attend === undefined) suivant.attend = t;              // since when its turn has come and it is not there
    const trop = t - suivant.attend > SUIVANT_ABANDON_S;
    if (!buf) {
      if (trop) { evites.set(p.id, t + EVITE_S); liberer(p.id); suivant = null; return; }              // not decoded 20 s after its turn: left for a minute, another is drawn
      demander(p.id); return;
    }
    let au = cur.ctx.currentTime + PRECISION;
    const recs = [], avant = { dernierDebut, arrivee, nom: F.nom, e: { ...etatDe(F.nom) } };
    if (avecNappe) {
      const n = F.phrases.get(F.nappe), nb = vivants.get(n.id);
      if (!nb) { demander(n.id); if (enCours.has(n.id)) { if (trop) suivant.sansNappe = true; return; } } else { recs.push(jouer(n, nb, { au, role: "nappe" })); au += NAPPE_AVANCE_S; suivant.nappe = n.id; }
    }
    const rp = jouer(p, buf, { au });
    rp.avant = avant; recs.push(rp);
    dernierDebut = t;
    // the share of time counts what sounds, the pedal under the phrase too:
    const fin = Math.max(...recs.map(r => r.fin));
    planifier(fin, fin - recs[0].au);
    if (suivant.arrivee) arrivee = false;
    suivant = null;
  }
  function fuites(t) {
    if (!F || !F.fuites || !cam || phraseEnCours() || !pret) return;
    const e = etatDe(F.nom);
    if (dernierMouvement === null || t - dernierMouvement < FUITE_ARRET_S || t - derniereFuiteT < FUITE_ENTRE_S || t < e.prochain) return;
    if (!eligible(t, false)) return;
    // never the same composition twice running (two rooms may share one):
    const autres = voisinesDe(salleId).map(s => [s, familleDe(s)]).filter(([, G]) => G && G !== F && G.nom !== derniereFuiteDe && !indisponible(G.phrases.get(G.arrivee).id));
    if (!autres.length) return;
    const [s, G] = autres[Math.min(autres.length - 1, Math.floor(hasard() * autres.length))], p = G.phrases.get(G.arrivee), buf = vivants.get(p.id), porte = sourceDePorte(s, cam);
    if (!buf) { demander(p.id); return; }
    if (!porte) return;
    const v = versLaTete(porte, cam);
    derniereFuiteT = t; derniereFuiteDe = G.nom;
    jouer(p, buf, { au: cur.ctx.currentTime + PRECISION, niveau: lin(FUITE_DB), fuite: { pan: panDe(v.az), bas: passeBasPorte(porte.dansAxe) }, role: "fuite" });
    planifier(cur.ctx.currentTime + PRECISION + buf.duration, buf.duration);
  }
  async function demarrer() {
    const c = ctxDe && ctxDe();
    if (!c) return;
    const dec = b => avecDelai(Promise.resolve().then(() => (decoder ? decoder(b) : c.decodeAudioData(b))), DELAI_DECODAGE_S);
    // the probe and the manifest go through the same time-limited request;
    const lire = async (url, corps) => { try { return await recuperer(url, corps); } catch (e) { reseauKO = true; throw e; } };
    const chercherSonde = async url => { const r = await lire(url, "octets"); return { ok: r.ok, arrayBuffer: async () => r.valeur }; };
    ext = await sonder({ decoder: dec, fetch: chercherSonde, base });
    const r = manifeste ? null : await lire(base + "manifeste-sons.json", "json");
    man = manifeste ? lireManifeste(manifeste) : r && r.ok ? lireManifeste(r.valeur) : null;      // no manifest (404): no music, no bar, nothing said
    if (ferme || !ext || !man || !man.familles.size) return;
    pret = true;
    F = familleDe(salleId);
    if (F) { seuilT = maintenant(); arrivee = true; etatDe(F.nom).prochain = Math.max(etatDe(F.nom).prochain, seuilT + F.repos[0]); }
  }
  function corps() {
    const t = maintenant();
    for (const a of [...attentes]) if (t >= a.fin) a.delai();
    if (!pret) {
      if (init && initReprise <= t && initEssais < 2 && peutCharger() && ctxDe && ctxDe()) { init = null; initReprise = Infinity; }      // the opening fell on a network fault: once more, a minute later
      if (!init && peutCharger() && ctxDe && ctxDe()) {
        initEssais++; reseauKO = false;
        init = demarrer().catch(() => { /* nothing is loaded, the museum sounds as it did */ }).then(() => { if (!pret && !ferme && reseauKO && initEssais < 2) initReprise = maintenant() + INIT_REPRISE_S; });
      }
      return;
    }
    if (!brancher() || !cur) return;
    const ok = ouvert() && !coupe;
    if (ok && !ouvertAvant) retourApres = Math.max(retourApres, t + RETOUR_FONDU_S + 5);
    ouvertAvant = ok;
    if (gestesEtat.assis && dernierMouvement !== null) dernierMouvement = t;
    for (const r of [...jouees]) if (r.ctx.currentTime > r.fin + 0.2) finir(r);
    gererFond(t);
    // a phrase set on the clock that has not begun is taken back when the world says "not now" (her …
    if (!ok || efface || gestesEtat.livre || filmOn || t < voixAu + gapVoix) for (const r of [...jouees]) if (r.ctx.currentTime < r.au) annuler(r);
    if (!ok) return;
    precharger(t);
    if (arrivee && t - seuilT > ARRIVEE_VALIDE_S) { arrivee = false; if (suivant && suivant.arrivee) { liberer(suivant.id); suivant = null; } }
    if (!F) return;
    fuites(t);
    if (phraseEnCours() || efface || gestesEtat.livre || filmOn) return;
    const e = etatDe(F.nom);
    if (!suivant && (arrivee || e.prochain - t < 8) && vivants.size < MAX) { const c = choisir(); if (c) { suivant = { id: F.phrases.get(c.nom).id, ...c, nappe: null }; demander(suivant.id); } }
    if (suivant && eligible(t, suivant.arrivee)) sonner(t);
  }
  function tick() { if (ferme) return; try { corps(); } catch { faute(); } }
  const garde = f => (...a) => { if (ferme) return; try { return f(...a); } catch { faute(); } };

  // ----- cut, way back, closing
  function couper() { if (ferme) return; coupe = true; arreter(0.02); if (suivant) { liberer(suivant.id); suivant = null; } }
  function reprendre() { if (ferme) return; coupe = false; retourApres = Math.max(retourApres, maintenant() + 6); }
  function fermer() {
    if (ferme) return;
    ferme = true;
    if (timer !== null) try { if (minuterie && minuterie.stop) minuterie.stop(timer); else clearInterval(timer); } catch { /* none */ }
    arreter(0.03);
    const c = cur; cur = null;
    if (c) setTimeout(() => { for (const n of [c.duck, c.fond]) try { n.disconnect(); } catch { /* unplugged */ } for (const r of [...jouees]) finir(r); }, 80).unref?.();
    vivants.clear(); octets.clear(); suivant = null;
  }
  if (minuterie !== null) { timer = (minuterie && minuterie.every ? minuterie.every : setInterval)(tick, PERIODE_MS); if (timer && timer.unref) timer.unref(); }

  const api = {
    salle: garde(salle), entendre: garde(entendre), gestes: garde(gerer), film: garde(film), couper, reprendre, fermer, tick,
    get ferme() { return ferme; },
    /** The nodes and records the bench reads (only with `essais`). */
    get sondes() { return essais ? { get duck() { return cur && cur.duck; }, get fond() { return cur && cur.fond; }, get jouees() { return jouees; }, vivants, octets } : undefined; },
    etat() {
      let nb = 0; for (const b of vivants.values()) if (b) nb += b.length * b.numberOfChannels * 4;
      return { famille: F && F.nom, salle: salleId, pret, format: ext, fautes, ferme, vivants: [...vivants.keys()], octetsDecodes: nb, octets: octetsNb, jouees: jouees.map(r => r.id), absents: [...absents],
        prochain: F ? etatDe(F.nom).prochain : null, efface, fond: fondCible, duck: duckCible, arrivee, debutVisite, vitesse, journal: journal.slice() };
    },
  };
  return api;
}
