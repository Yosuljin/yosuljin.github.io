// The clock of the visit (D170 (d) 265 to 267): one sky for the whole museum. A visit is an evening: the sky starts at 16:10 and runs sixteen
// times faster than the watch, but it changes by STEPS only (16:10, 17:10, 17:50, 18:34, at 0, 225, 375 and 540 s of the visit), each a
// fade of 20 s that starts only while no window and no bit of sky is in the field of view; a sky that has been in view 60 s too long
// fades anyway, over 90 s, too slowly to be seen. Only the bench under the sky disc shows it moving (continuous). The hour is the visit's, never
// the computer's: the address fixes it for the proofs (?heure=HH:MM or ?temps=seconds), the rain is drawn from the local DATE (one day in three).
// Pure: no DOM, no GL, no wall clock (the caller passes the time that passed and whether the sky is in view), no allocation in the loop:
// Node plays it as the page does. The state it fills is the one rendu.ciel(etat) reads (the contract of the lots A and B):
//   { phase 0..3 (a float: the step shown and how far its fade has gone), poids [jour, bleu, lampes] (sum 1), soleil { dir [x, y, z] (unit, towards
//     the sun, x east, z south, y up), intensite 0..1 }, zenith [r, g, b], horizon [r, g, b] (linear), etoiles 0..1, pluie 0..1, lampes 0..1 }

/** The clock of the plan (plan.json `temps`), for a plan that has none: the same numbers. */
export const TEMPS_DEFAUT = {
  depart: "16:10", vitesse: 16,
  etapes: [{ de_s: 0, heure: "16:10" }, { de_s: 225, heure: "17:10" }, { de_s: 375, heure: "17:50" }, { de_s: 540, heure: "18:34" }],
  lampes: { de_s: 244, heure: "17:15" },
  pluie: { averse: { de_s: 150, a_s: 270 }, bruine: { de_s: 510, a_s: 660 } },
};
export const FONDU_S = 20, FORCE_APRES_S = 60, FONDU_FORCE_S = 90;        // the rules of the steps (the plan's prose, plan.json temps.regle_des_etapes)
const DT_MAX = 5;                                                           // a frame that comes late (a hidden tab, a dialog) does not eat the evening
const AVERSE = 1, BRUINE = 0.35;                                            // the strength of the two rains

/** "16:10" -> 16.1667 (hours). */
export const heureEnNombre = s => { const m = /^(\d{1,2})[:h.](\d{2})$/.exec(String(s).trim()); return m ? +m[1] + +m[2] / 60 : NaN; };
/** 17.25 -> "17:15". */
export const heureEnTexte = h => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

// ---------- The address ----------
/**
 * What the address fixes, for the proofs: ?heure=HH:MM (or 16.2, in hours) fixes the hour of the sky; ?temps=300 the seconds of the visit;
 * ?temps=pluie and ?temps=sec the weather (the plan's own words). Anything else is ignored. -> { heure: hours | null, temps: seconds | null, pluie: true | false | null }.
 */
export function lireAdresse(recherche) {
  const sortie = { heure: null, temps: null, pluie: null };
  let q;
  try { q = new URLSearchParams(String(recherche || "")); } catch { return sortie; }
  const h = q.get("heure");
  if (h !== null && h !== "") { const n = /[:h]/.test(h) ? heureEnNombre(h) : Number(h.replace(",", ".")); if (Number.isFinite(n) && n >= 0 && n < 24) sortie.heure = n; }
  const t = q.get("temps");
  if (t === "pluie") sortie.pluie = true;
  else if (t === "sec") sortie.pluie = false;
  else if (t !== null && t !== "" && Number.isFinite(Number(t.replace(",", "."))) && Number(t.replace(",", ".")) >= 0) sortie.temps = Number(t.replace(",", "."));
  return sortie;
}

// ---------- The rain ----------
/** Does it rain on this day? One in three, from the LOCAL date alone (a Date, or { annee, mois, jour }): the same all day, the same for everyone. */
export function pluieDuJour(date) {
  let a, m, j;
  if (date && typeof date.getFullYear === "function") { a = date.getFullYear(); m = date.getMonth() + 1; j = date.getDate(); }
  else if (date && Number.isFinite(date.annee)) { a = date.annee; m = date.mois; j = date.jour; }
  else return false;
  // a small integer hash (a mix of the three numbers), so that two neighbouring days are not neighbours in the draw
  let x = (a * 372 + m * 31 + j) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x ^= x >>> 16;
  return (x >>> 0) % 3 === 0;
}

/** The strength of the rain at `t` seconds of the visit, on a rainy day: the shower, then the drizzle, each coming and going over a few seconds. */
export function forcePluie(pluie, t) {
  const bande = (b, force, montee) => (b && t > b.de_s && t < b.a_s ? force * Math.min(1, (t - b.de_s) / montee, (b.a_s - t) / montee) : 0);
  return Math.max(bande(pluie?.averse, AVERSE, 8), bande(pluie?.bruine, BRUINE, 10));
}

// ---------- The sun and the sky ----------
const H0 = 16 + 10 / 60;               // the first step: 16:10
const POIDS = [[1, 0, 0], [0.5, 0.5, 0], [0, 0.7, 0.3], [0, 0.2, 0.8]];                                    // day, blue hour, lamps, at each step
const ZENITH = [[0.12, 0.25, 0.5], [0.06, 0.12, 0.3], [0.015, 0.04, 0.14], [0.004, 0.008, 0.03]];            // linear
const HORIZON = [[0.75, 0.72, 0.62], [0.8, 0.32, 0.12], [0.1, 0.14, 0.3], [0.012, 0.022, 0.06]];

/** The sun's height above the horizon (degrees) at an hour: 12 at 16:10, on the horizon an hour later (the plan), going down; higher, slowly, before. */
export const hauteurSoleil = h => (h >= H0 ? 12 - 12 * (h - H0) : 21 - 9 * Math.exp(-(H0 - h) * 4 / 3));
/** Its bearing (degrees from the north, clockwise): west-south-west at the start, a little more to the west as it sets. */
export const azimutSoleil = h => Math.max(170, Math.min(262, 247.5 + (h < H0 ? 16 : 4.5) * (h - H0)));

const lerp = (a, b, k) => a + (b - a) * k;
const lisse = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Is the segment (ax, az) - (bx, bz) cut by the rectangle? (a wall between the eye and a window.) Allocation-free: no array, and no number kept outside the function (a number in a module variable is boxed at each write). */
function coupe(ax, az, bx, bz, r) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  if (Math.abs(dx) < 1e-12) { if (ax < r[0] || ax > r[2]) return false; }
  else {
    let u = (r[0] - ax) / dx, v = (r[2] - ax) / dx;
    if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  if (Math.abs(dz) < 1e-12) return !(az < r[1] || az > r[3]);
  let u = (r[1] - az) / dz, v = (r[3] - az) / dz;
  if (u > v) { const w = u; u = v; v = w; }
  if (u > t0) t0 = u;
  if (v < t1) t1 = v;
  return t0 <= t1;
}

/**
 * Is a window or a bit of sky in the field of view? `ouvertures`: [{ x0, z0, x1, z1, h (the height it is seen at: a window's middle, a skylight's roof), toit (a skylight: seen
 * by looking up) }], `murs` the rectangles that stop the sight, `cam` { x, z, yaw, pitch }. The test is a cone of `demi` radians each way round the eye's axis (wide:
 * a fade that starts when the sky is at the edge of the eye would be seen), and a line from the eye that no wall cuts. Allocation-free.
 */
export function cielEnVue(cam, ouvertures, murs, demi = 1.05, demiVertical = 0.75) {
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), oeil = 1.62;
  for (let i = 0; i < ouvertures.length; i++) {
    const o = ouvertures[i];
    for (let k = 0; k < 3; k++) {                                           // the two ends and the middle
      const px = k === 0 ? o.x0 : k === 1 ? o.x1 : (o.x0 + o.x1) / 2, pz = k === 0 ? o.z0 : k === 1 ? o.z1 : (o.z0 + o.z1) / 2;
      const dx = px - cam.x, dz = pz - cam.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d < 0.05) return true;
      if (Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > demi) continue;
      const mont = Math.atan2((o.h ?? 2) - oeil, d);
      if (Math.abs(mont - cam.pitch) > demiVertical && !(o.toit && d < 2)) continue;
      let libre = true;
      for (let m = 0; m < murs.length && libre; m++) if (coupe(cam.x, cam.z, px, pz, murs[m])) libre = false;
      if (libre) return true;
    }
  }
  return false;
}

// ---------- The clock ----------
/**
 * temps: the plan's `temps` (or none: TEMPS_DEFAUT). options: { recherche (the address's query), date (a Date: the rain), calme (reduced motion: the hour stands still) }.
 * -> { etat, avancer(dt, enVueCiel, enVueLampes), ... }
 */
export function creerHorloge(temps, { recherche = "", date = null, calme = false } = {}) {
  let T = temps && Array.isArray(temps.etapes) && temps.etapes.length ? temps : TEMPS_DEFAUT;
  let heures, instants, VITESSE, lampesDe, pluie;
  const regler = tps => {
    T = tps && Array.isArray(tps.etapes) && tps.etapes.length >= 2 ? tps : TEMPS_DEFAUT;
    heures = T.etapes.map(e => heureEnNombre(e.heure)); instants = T.etapes.map(e => e.de_s);
    VITESSE = Number.isFinite(T.vitesse) ? T.vitesse : 16;
    lampesDe = Number.isFinite(T.lampes?.de_s) ? T.lampes.de_s : 244;
    pluie = T.pluie || TEMPS_DEFAUT.pluie;
  };
  regler(T);
  const adresse = lireAdresse(recherche);
  const jourDePluie = adresse.pluie !== null ? adresse.pluie : pluieDuJour(date);

  // the state the drawing reads: made once, written in place
  const etat = { phase: 0, poids: [1, 0, 0], soleil: { dir: [0, 0, 1], intensite: 1 }, zenith: [0, 0, 0], horizon: [0, 0, 0], etoiles: 0, pluie: 0, lampes: 0 };

  let t = 0;                       // seconds of the visit
  let etage = 0, p = 0, vueCompte = 0, force = false;     // the ladder: the step shown, how far its fade towards the next has gone, the sky's seconds in view since it was due
  let lampesVue = 0, lampesAllumees = false;
  let ecart = 0;                   // hours added to the ladder by a hand on the lamp or by the bench (they ease in and out)
  let continu = false, main = null, calmeVoulu = !!calme;
  const fixe = adresse.heure !== null || adresse.temps !== null;
  const nbEtapes = () => heures.length;
  const dernier = () => nbEtapes() - 1;
  const echeance = s => { let k = 0; for (let i = 0; i < instants.length; i++) if (s >= instants[i]) k = i; return k; };

  /** The hour on the ladder: the step shown plus how far its fade has gone. */
  const heureEchelle = () => (etage >= dernier() ? heures[dernier()] : heures[etage] + (heures[etage + 1] - heures[etage]) * p);
  /** The visit's own hour (the sky at full speed): what the bench shows. */
  const heureContinue = s => {
    if (s <= instants[0]) return heures[0];
    for (let i = 0; i < dernier(); i++) if (s < instants[i + 1]) return lerp(heures[i], heures[i + 1], (s - instants[i]) / (instants[i + 1] - instants[i]));
    return heures[dernier()];
  };
  const tDeHeure = h => {                    // the visit second that has this hour (for the rain and the lamps of ?heure=)
    if (h <= heures[0]) return 0;
    for (let i = 0; i < dernier(); i++) if (h < heures[i + 1]) return lerp(instants[i], instants[i + 1], (h - heures[i]) / (heures[i + 1] - heures[i]));
    return instants[dernier()] + (h - heures[dernier()]) * 3600 / VITESSE;
  };
  /** The position of an hour on the timeline of steps: 0 at the first, 3 at the last (a float). */
  const phaseDe = h => {
    if (h <= heures[0]) return 0;
    for (let i = 0; i < dernier(); i++) if (h < heures[i + 1]) return i + (h - heures[i]) / (heures[i + 1] - heures[i]);
    return dernier();
  };

  let hAff = heures[0];
  function ecrire() {
    // the colours are those of four steps: a plan with more (or fewer) steps is spread over the same four (the phase stays 0..3)
    const ph = phaseDe(hAff) * 3 / Math.max(1, dernier()), i = Math.min(Math.floor(ph), 2), k = ph - i;     // between the colours of step i and i + 1
    const j = Math.min(i, POIDS.length - 2);
    etat.phase = ph;
    for (let c = 0; c < 3; c++) {
      etat.poids[c] = lerp(POIDS[j][c], POIDS[j + 1][c], k);
      etat.zenith[c] = lerp(ZENITH[j][c], ZENITH[j + 1][c], k);
      etat.horizon[c] = lerp(HORIZON[j][c], HORIZON[j + 1][c], k);
    }
    const el = hauteurSoleil(hAff), az = azimutSoleil(hAff), r = el * Math.PI / 180, a = az * Math.PI / 180;
    etat.soleil.dir[0] = Math.cos(r) * Math.sin(a); etat.soleil.dir[1] = Math.sin(r); etat.soleil.dir[2] = -Math.cos(r) * Math.cos(a);
    etat.soleil.intensite = lisse(0, 12, el);
    etat.etoiles = Math.max(0, Math.min(1, ph - 2));
    etat.pluie = jourDePluie ? (adresse.pluie === true && fixe ? (t < 375 ? AVERSE : BRUINE) : forcePluie(pluie, t)) : 0;     // a proof that fixes the hour AND asks for rain gets rain at that hour (the shower before the blue hour, the drizzle after)
    // a hand on the lamp sets the hour of the whole museum, so the lamps follow that hour too (the night sky of 18:34 with the lamps out was a contradiction); let go, they follow the visit again (B3a, D170 (d) 405)
    etat.lampes = (main !== null ? hAff >= heureEnNombre(T.lampes?.heure ?? TEMPS_DEFAUT.lampes.heure) - 1e-9 : lampesAllumees) ? 1 : 0;
  }

  /** The ladder alone: where the steps stand at `s` seconds, settled (what ?temps= shows, and what a visitor who never looks away finds). */
  function poserA(s) {
    if (!Number.isFinite(s)) return;                      // a time that is no time leaves the sky where it stands
    if (s < 0) s = 0;
    t = s; etage = echeance(s); p = 0; vueCompte = 0; force = false; ecart = 0;
    lampesAllumees = s >= lampesDe; lampesVue = 0;
    hAff = heureEchelle();
  }
  if (adresse.heure !== null) { hAff = adresse.heure; t = tDeHeure(adresse.heure); lampesAllumees = t >= lampesDe; }
  else if (adresse.temps !== null) poserA(adresse.temps);
  ecrire();

  function avancer(dt, enVue = false, enVueLampes = enVue) {
    if (fixe || !(dt > 0)) { ecrire(); return; }
    if (calmeVoulu) {                                      // reduced motion: the steps stand still, but a hand on the lamp still sets the hour, at once (no easing)
      const echelle = heureEchelle();
      ecart = main !== null ? main - echelle : 0; hAff = echelle + ecart; ecrire(); return;
    }
    if (dt > DT_MAX) dt = DT_MAX;
    t += dt;
    // ---- the ladder
    const due = echeance(t);
    if (etage < dernier() && (p > 0 || etage < due)) {
      if (!force && enVue) { vueCompte += dt; if (vueCompte >= FORCE_APRES_S) force = true; }
      if (force) p += dt / FONDU_FORCE_S; else if (!enVue) p += dt / FONDU_S;
      if (p >= 1) { etage++; p = 0; force = false; vueCompte = 0; }
    }
    // ---- the lamps: one click, out of sight (or after 60 s in view)
    if (!lampesAllumees && t >= lampesDe) {
      if (!enVueLampes) lampesAllumees = true;
      else { lampesVue += dt; if (lampesVue >= FORCE_APRES_S) lampesAllumees = true; }
    }
    // ---- the hand on the lamp, the bench: the gap to the ladder eases (the bench follows the sky at full speed, a little behind)
    const echelle = heureEchelle();
    const cible = main !== null ? main - echelle : continu ? heureContinue(t) - echelle : 0;
    if (cible !== ecart) {
      const a = 1 - Math.exp(-dt * (main !== null ? 1.2 : continu ? 0.8 : 1.2));
      ecart += (cible - ecart) * a;
      if (Math.abs(cible - ecart) < 1e-4) ecart = cible;
    }
    hAff = echelle + ecart;
    ecrire();
  }

  return {
    etat,
    avancer,
    regler,
    /** Seconds of the visit. */
    get visite() { return t; },
    /** The hour shown, in hours (16.17 at the start). */
    get heure() { return hAff; },
    /** The step shown and how far its fade has gone: { etage, fondu (0..1), force }. */
    get echelle() { return { etage, fondu: p, force }; },
    get fixe() { return fixe; },
    get jourDePluie() { return jourDePluie; },
    /** The bench: true makes the sky run in view at full speed; false hands it back to the steps, which go on from where the sky stands (never back). */
    set continu(v) {
      v = !!v;
      if (v === continu) return;
      if (!v && !fixe) {
        // the steps take what the bench showed: the step it has reached, and how far towards the next
        let k = 0;
        for (let i = 0; i < dernier(); i++) if (hAff >= heures[i]) k = i;
        if (hAff >= heures[dernier()]) { etage = dernier(); p = 0; }
        else { etage = k; p = Math.max(0, Math.min(1, (hAff - heures[k]) / (heures[k + 1] - heures[k]))); }
        vueCompte = 0; force = false; ecart = 0;
      }
      continu = v;
    },
    get continu() { return continu; },
    /** The hand on the lamp of the model: an hour (hours), or null to give the sky back to the visit. */
    set main(h) { main = h === null || h === undefined ? null : Math.max(0, Math.min(24, +h)); },
    get main() { return main; },
    set calme(v) { calmeVoulu = !!v; },
    get calme() { return calmeVoulu; },
    /** Back to the start (a new visit). */
    recommencer() { poserA(0); lampesAllumees = false; hAff = heures[0]; main = null; continu = false; ecrire(); },
    /** The visit's seconds, set at once (a test, a proof). */
    poserA(s) { poserA(s); ecrire(); },
  };
}
