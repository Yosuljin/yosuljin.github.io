// AlmaS, the museum's guide (D168 b 4): she welcomes the visitor at the entrance, presents each room, follows the
// visitor — a light that floats beside them — and shows the way. She speaks Mandarin: heard through the browser's
// voice (zh-CN), read in simplified characters, subtitled in English; with no such voice on the device, or the site's
// sound off, the writing alone. What she says is in batiment.js (PAROLES).
import { PAROLES, DERIVE, PARCOURS, ARRIVEES, salleEn } from "./batiment.js?v=20261103-r1";
import { PLAN } from "./plan.js?v=20261103-r1";
import { cheminPlan, pointDegage, pointDuGuide, preparerChemin, segmentLibre, pointLibre } from "./plan-derive.js?v=20261103-r1";
import { ouAttend, devantLe, DEVANT_M, SALLE_MUETTE } from "./almas-regles.js?v=20261103-r1";
import { isEnabled, onSoundChange, sortieVoix, volumeVoixNavigateur } from "../ui/sound.js?v=20261104-r1";

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
const tactile = () => matchMedia("(pointer: coarse)").matches;

/** The voice she speaks with: a Mandarin voice of mainland China first, any Mandarin one after; never Cantonese. */
function voixChinoise() {
  if (!synth) return null;
  const v = synth.getVoices().filter(x => /^zh/i.test(x.lang) && !/HK|yue/i.test(x.lang));
  return v.find(x => /zh[-_]CN/i.test(x.lang) && /Xiaoxiao|Huihui|Tingting|Yaoyao|普通话|Mandarin/i.test(x.name))
    || v.find(x => /zh[-_]CN/i.test(x.lang)) || v[0] || null;
}

// Her recorded voice (voix/index.json, made once from PAROLES): for each line, its file and the text it was recorded from — a line
// whose text has changed since is not played. It goes through the site's own audio (sound.js, sortieVoix), so every device hears the
// same voice, whatever voices it holds, and the sound button governs it. The browser's Mandarin voice only takes a line that has no
// recording (or whose recording did not load); with neither, the writing alone.
const VOIX = "voix/";
let indexVoix = null, indexPromesse = null;
const octets = new Map(), tampons = new WeakMap();
function chargerIndex() {
  if (!indexPromesse) indexPromesse = fetch(VOIX + "index.json").then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => (indexVoix = j));
  return indexPromesse;
}
function octetsDe(fichier) {
  if (!octets.has(fichier)) octets.set(fichier, fetch(VOIX + fichier).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  return octets.get(fichier);
}
/** A recording decoded for an audio context (once per context). */
function tampon(ctx, fichier) {
  let m = tampons.get(ctx);
  if (!m) tampons.set(ctx, m = new Map());
  if (!m.has(fichier)) m.set(fichier, octetsDe(fichier).then(b => (b ? ctx.decodeAudioData(b.slice(0)) : null)).catch(() => null));
  return m.get(fichier);
}
const enregistre = (cle, tact, zh) => { const e = indexVoix?.[cle + (tact ? ".tactile" : "")]; return e && e.zh === zh ? e.fichier : null; };

export function createAlmas({ soustitres, zh, en, annonce }) {
  const pos = { x: 0, y: 1.75, z: 7.6, parle: false };
  // `avecVoix`: a voice will really be heard for the line being said (a recording, or the browser's voice): the decor and the figures give her
  // way only then (`entendue`), whatever voices the device holds.
  let voixNav = voixChinoise(), file = [], courante = null, minuterie = 0, guide = null, jeton = 0, source = null, avecVoix = false;
  // The contract of the voice by room (D170 (d) 267): voix({ salle, mode: "parle" | "tais" }) at the start and the end of each line, for the sound (espace.js)
  // to give her voice the reverberation, the filter and the level of the room she is in. aParle: she has said her first words (she is four metres ahead until then).
  let aParle = false, salleIci = null, enParole = false;
  const ecouteurs = [];
  const voix = ev => { for (const f of ecouteurs) { try { f(ev); } catch {} } };
  const dit = mode => { if (mode === "parle") enParole = true; else if (!enParole) return; else enParole = false; voix({ salle: salleIci, mode }); };
  const qa = { enregistrees: 0, navigateur: 0 };
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__YOSULJIN_ALMAS_QA = qa;   // local QA only: which voice took each line
  // A line cut by another one fades out in about 60 ms instead of stopping dead (a hard stop clicks).
  const arreter = () => {
    const s = source; source = null;
    if (!s) return;
    try { const t = s.context.currentTime; s._gain?.gain.setTargetAtTime(0, t, 0.018); s.stop(t + 0.1); } catch {}
  };
  // The recordings (about 1.6 MB) come in two waves once the museum runs and the sound is on: the first lines at once, the rest 4 s later,
  // and only the ones this device can say (keyboard or touch). With "save data" on, each one loads when its line is due.
  const D_ABORD = ["bienvenue", "commandes", "commandes.tactile", "hall"];
  const pourCetAppareil = k => (tactile() ? k !== "commandes" && k !== "aether" : !k.endsWith(".tactile"));
  const preparer = () => {
    if (!isEnabled()) return;
    chargerIndex().then(j => {
      if (!j || navigator.connection?.saveData) return;   // with "save data" only the index (a few kB) comes
      const cles = Object.keys(j).filter(k => j[k]?.fichier && pourCetAppareil(k));
      cles.filter(k => D_ABORD.includes(k)).forEach(k => octetsDe(j[k].fichier));
      setTimeout(() => cles.filter(k => !D_ABORD.includes(k)).forEach(k => octetsDe(j[k].fichier)), 4000);
    });
  };
  preparer();
  (typeof requestIdleCallback === "function" ? requestIdleCallback : f => setTimeout(f, 200))(() => preparerChemin(DERIVE));   // the graph of her ways, made once, out of a frame
  if (synth) synth.addEventListener?.("voiceschanged", () => { voixNav = voixChinoise(); });
  onSoundChange(on => { if (!on) { synth?.cancel(); arreter(); } else preparer(); });

  /** The line as the visitor reads it: their language's text (fr, en, or the Mandarin in traditional characters), { lang, texte }. The voice stays Mandarin (`zh`). */
  const ecrite = ligne => {
    const L = document.documentElement?.getAttribute?.("data-langue") || "fr";
    if (L === "zh-Hant" && ligne.zht) return { lang: "zh-Hant", texte: ligne.zht };
    return L === "en" || !ligne.fr ? { lang: "en", texte: ligne.en } : { lang: "fr", texte: ligne.fr };
  };
  function montrer(ligne) {
    // One line, in the visitor's language: the Mandarin in traditional characters on the large line (zh), French and English on the other (en).
    const e = ecrite(ligne), chinois = e.lang === "zh-Hant", haut = chinois ? zh : en, bas = chinois ? en : zh;
    haut.textContent = e.texte; haut.lang = e.lang; haut.hidden = false;
    bas.textContent = ""; bas.hidden = true;
    if (soustitres.dataset) soustitres.dataset.ligne = chinois ? "zh" : "texte";
    // The subtitles are not a live region (they come and go with `hidden`): the line is read from this one, always there.
    if (annonce) { annonce.textContent = e.texte; annonce.lang = e.lang; }
    soustitres.hidden = false;
    soustitres.classList.remove("is-out");
  }
  function cacher() {
    if (annonce) annonce.textContent = "";
    soustitres.classList.add("is-out");
    clearTimeout(minuterie);
    minuterie = setTimeout(() => { if (!courante) soustitres.hidden = true; }, 400);
  }
  function suivante() {
    // A line that no longer fits (a room's words, the visitor gone from it) is let go, and told so.
    while (file.length && file[0].si && !file[0].si()) file.shift().sinon?.();
    courante = file.shift() || null;
    pos.parle = !!courante;
    if (!courante) { dit("tais"); cacher(); return; }
    aParle = true; dit("parle");
    clearTimeout(minuterie);
    montrer(courante);
    // The writing stays as long as she speaks, or as long as it takes to read it.
    const ec = ecrite(courante), lire = Math.max(2600, ec.texte.length * (ec.lang === "zh-Hant" ? 250 : 62));
    // Each line has its token: a callback of a line that has been replaced (cancel() ends or fails the old utterance
    // after the new one began) must not shorten the new line.
    const mon = ++jeton;
    let fini = false;
    const done = () => { if (fini || mon !== jeton) return; fini = true; dit("tais"); minuterie = setTimeout(suivante, 450); };
    // Without a recording, the browser's Mandarin voice; without either, the writing alone. The browser's voice does not go through the
    // site's audio graph: the bars of the mixer reach it by the volume of the utterance (fixed when the line begins), and at zero it says nothing.
    const parler = () => {
      const niveau = volumeVoixNavigateur();
      if (synth && voixNav && isEnabled() && niveau > 0) {
        qa.navigateur++;
        const u = new SpeechSynthesisUtterance(courante.zh);
        u.lang = voixNav.lang; u.voice = voixNav; u.rate = 0.98; u.pitch = 1.08; u.volume = niveau;
        u.onend = done; u.onerror = () => setTimeout(done, lire);
        synth.speak(u);
        // A voice that never starts (a refused one) does not hold the writing back.
        setTimeout(() => { if (mon === jeton && !synth.speaking && !fini) setTimeout(done, lire); }, 1200);
      } else minuterie = setTimeout(done, lire);
    };
    const sortie = isEnabled() ? sortieVoix() : null;
    const fichier = sortie ? enregistre(courante.cle, courante.tact, courante.zh) : null;
    avecVoix = !!fichier || !!(synth && voixNav && isEnabled());
    if (fichier) {
      tampon(sortie.ctx, fichier).then(buf => {
        if (mon !== jeton || fini) return;
        if (!buf) { avecVoix = !!(synth && voixNav && isEnabled()); parler(); return; }   // a recording that did not load or decode: the browser's voice, or the writing
        qa.enregistrees++;
        const src = sortie.ctx.createBufferSource(), g = sortie.ctx.createGain();
        src.buffer = buf; src.connect(g); g.connect(sortie.noeud); src._gain = g;
        src.onended = () => { if (source === src) source = null; done(); };
        source = src; src.start(sortie.ctx.currentTime + 0.1);   // a breath of 0.1 s after the subtitle appears
        // A source that never ends does not hold the writing back.
        setTimeout(() => { if (mon === jeton && !fini) done(); }, buf.duration * 1000 + 1500);
      });
    } else parler();
  }

  /**
   * Says a line of PAROLES (its touch-screen version on a touch screen). `ensuite` queues it after the current one;
   * `si`, asked when its turn comes, says whether it still fits — if not, it is let go and `sinon` called.
   */
  function dire(cle, { ensuite = false, si = null, sinon = null } = {}) {
    const p = PAROLES[cle];
    if (!p) return;
    const ligne = tactile() && p.tactile ? p.tactile : p;
    if (!ensuite) { file.forEach(l => l.sinon?.()); file = []; jeton++; synth?.cancel(); arreter(); clearTimeout(minuterie); courante = null; dit("tais"); }
    file.push({ zh: ligne.zh, en: ligne.en, fr: ligne.fr, zht: ligne.zht, cle, tact: ligne !== p, si, sinon });
    if (!courante) suivante();
  }
  function taire() { file.forEach(l => l.sinon?.()); file = []; jeton++; synth?.cancel(); arreter(); clearTimeout(minuterie); courante = null; pos.parle = false; dit("tais"); cacher(); }

  /**
   * The way from (x, z) to a point of a room, from any room to any room: straight within a room; otherwise the shortest way
   * over the graph of the doors (plan-derive.js cheminPlan), through the points a step before and after each door. With no way
   * (a plan in pieces), straight. Returns [[x, z], …].
   */
  function chemin(x, z, cible) { return cheminPlan(DERIVE, x, z, cible.salle, cible.x, cible.z); }

  /** The room that follows `id` in the guided visit (the plan's PARCOURS), or null at its end or for a room it does not name. */
  function apres(id) { const i = PARCOURS.indexOf(id); return i >= 0 && i + 1 < PARCOURS.length ? PARCOURS[i + 1] : null; }
  /** The stops of the guided visit, in the plan's order, each as a target for mener(): { salle, x, z } (the room's arrival). */
  function arrets() { return PARCOURS.filter(id => ARRIVEES[id]).map(id => ({ salle: id, x: ARRIVEES[id].x, z: ARRIVEES[id].z })); }

  /** Leads the visitor to a point: the way is drawn, she goes ahead on it; `arrivee` is called on arrival. */
  function mener(cible, arrivee) { guide = { cible, arrivee }; dire("suivre"); }
  function lacher() { guide = null; }

  const lisse = (a, b, dt, k) => a + (b - a) * (1 - Math.exp(-dt * k));
  /**
   * Moves her. Ahead of the visitor on the way when she leads (four metres); before her first words, four metres ahead on the axis of their eyes; where the
   * plan says she waits (almas.attente) in a room she has not spoken in yet — and in the garden, where she stops; else beside them, a step ahead to their right.
   * `vues`: the rooms she has spoken in.
   */
  function avancer(dt, j, vues = null) {
    let tx, tz, ty = 1.75, k = guide ? 3.2 : 2.2;
    const fx = -Math.sin(j.yaw), fz = -Math.cos(j.yaw), rx = Math.cos(j.yaw), rz = -Math.sin(j.yaw);
    const ici = salleEn(j.x, j.z);
    salleIci = ici ? ici.id : salleIci;
    let route = null;
    if (guide) {
      route = chemin(j.x, j.z, guide.cible);
      const reste = route.reduce((s, p, i) => i ? s + Math.hypot(p[0] - route[i - 1][0], p[1] - route[i - 1][1]) : 0, 0);
      if (reste < 1.4) {
        const a = guide.arrivee; guide = null; route = null;
        dire("arrive");
        a?.();
      } else {
        // Two metres along the way, at the height of the eyes, but never past a wall the visitor could not walk to (plan-derive.js pointDuGuide).
        [tx, tz] = pointDuGuide(DERIVE, route, j.x, j.z, reste, DEVANT_M);
        ty = 1.55;
      }
    } else if (!aParle) {
      const p = devantLe(j, (ax, az, bx, bz) => segmentLibre(DERIVE, ax, az, bx, bz), (x, z) => pointLibre(DERIVE, x, z));
      if (p) { [tx, tz] = p; ty = 1.6; k = 4.5; }
    } else if (ici && (ici.id === SALLE_MUETTE || (vues && !vues.has(ici.id)))) {
      const a = ouAttend(PLAN, ici.id);
      if (a) { [tx, tz] = a; }
    }
    // Beside the visitor, a step ahead to their right; in a doorway narrower than two metres her place is dead ahead, never in the jamb.
    if (tx === undefined) { [tx, tz] = pointDegage(DERIVE, j.x + fx * 1.25, j.z + fz * 1.25, j.x + fx * 1.25 + rx * 0.85, j.z + fz * 1.25 + rz * 0.85, 0.3, [j.x, j.z]); }
    pos.x = lisse(pos.x, tx, dt, k); pos.z = lisse(pos.z, tz, dt, k); pos.y = lisse(pos.y, ty, dt, 2);
    return route;
  }

  return {
    pos, dire, taire, mener, lacher, avancer, chemin, apres, arrets, get guide() { return guide; },
    /** The browser's Mandarin voice, if the device has one (null: the recordings or the writing alone). */
    get voixNavigateur() { return voixNav; },
    /** A voice will really be heard for the line being said (a recording, or the browser's voice) while she speaks. */
    get entendue() { return pos.parle && avecVoix; },
    /** The contract of the voice by room: almas.voix({ salle, mode: "parle" | "tais" }); it reaches the listeners (surVoix). */
    voix,
    /** Registers a listener of voix(ev) — musee.js hands it to the sound (espace.voix). */
    surVoix(f) { if (typeof f === "function") ecouteurs.push(f); },
    /** Has she said her first words? (Before that she is four metres ahead of the visitor.) */
    get aParle() { return aParle; },
    /** A new visit: she has not spoken yet. */
    recommencer() { aParle = false; },
    get salle() { return salleIci; },
  };
}
