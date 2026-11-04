// The place in data: the height of each room, its volume, the depth of a threshold, the air of each room. The single source
// of what the image and the sound share (IMMERSION-musee.md, I1): the day the image and the sound read it, no other module
// will have its own height, its own threshold or its own fog. Until then acoustique.js keeps a copy of HAUTEURS and VOLUMES
// (test.mjs of this lot compares them) and its own door weights (poidsSalles, a 1.5 m fade where seuil() has 2.25 m), to be
// replaced by seuil() in the lot of the sound that reads this file; rendu.js keeps BG, DENS and MURS_HAUT. Pure: no DOM, no
// GL, no clock, so Node can play it. Nothing reads it yet; the lots that follow do (the ceiling in rendu.js, the air with
// the light, the volumes and the reverberation in acoustique.js).
// Units are metres, x to the east, z to the south, y up, the floor at y = 0.
//
// Wiring rendu.js, with the lot of the ceiling and not before the proofs on the real GPU of the third round have been replayed.
// The heights below are for tiers 1 and 2 ONLY: at tier 0 the picture of today stays, MURS_HAUT for every wall and every lintel,
// 0.042 and BG for the air (airPlat()). Tiers 1 and 2, all of it, so that the image and the lintels agree:
//   - the wall loop (`for (const [x0, z0, x1, z1] of MURS)`, the call wall(solid, x0, z0, x1, z1, 0, MURS_HAUT, ...)) and the
//     lit line at the top of each wall (MURS_HAUT - 0.02) take HAUTEURS_MURS[i] (the loop becomes a forEach with its index);
//   - the lintels (wall(solid, p.x0, ..., PORTE_HAUT, MURS_HAUT, ...)) take HAUTEURS_PORTES[i]; the door's frame stays at PORTE_HAUT;
//   - whatever hangs from or sits on the ceiling (the lamps' cords, the piece above the hall) reads hauteurSalle(id), and the
//     api's hauteur(id) answers hauteurSalle(id); MURS_HAUT stays only as the fallback of an unknown id;
//   - the air of each room is NOT part of this wiring: it is put off and wired with the light. When it is: ONE density and ONE
//     fog colour per frame, read once (airEn(eye.x, eye.z, teintes, SORTIE_AIR)), then used by uDens, uFog, the clear colour
//     AND the fades of the signs and of the images (the two Math.exp(-DENS * DENS * d * d)), so that the signs go out at the
//     same range as the geometry;
//   - the lowest tier (tier 0, no define) calls airPlat(), NOT airEn without tints: airPlat() is today's air (0.042, BG).
// On a hot path (once per frame, and the sound reads the same) pass the last argument (a work object made once, with an array
// `fog` of its own: const SORTIE_AIR = { dens: 0, fog: [0, 0, 0] }, never a copy of AIR_AUJOURDHUI or of airPlat()'s answer,
// whose `fog` is the frozen BG): without it the functions allocate their answer; with it, they allocate nothing.
import { SALLES, MURS, PORTES, MURS_HAUT, GRAPHE, DERIVE } from "./batiment.js?v=20261103-r1";
import { BG } from "./matieres.js?v=20261103-r1";

/** Smoothstep on [0, 1]: 0 below, 1 above, its slope nil at both ends. */
export const lisse = t => { const k = t <= 0 ? 0 : t >= 1 ? 1 : t; return k * k * (3 - 2 * k); };

// A table is read by its own keys only: an id like "constructor" or "toString" is no room (it would answer a function).
const possede = (table, id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(table, id);

// ---------- Heights, read from the plan (today's: the hall 5.6 m, Aether 7.0 m, the four side rooms 3.2 m; taste choice 6) ----------
// An open-air space has no ceiling: its height is a reference (4.2 m unless the plan says), and aPlafond(id) says it.
export const HAUTEURS = Object.freeze(Object.fromEntries(SALLES.map(s => [s.id, s.h])));
const DEHORS = new Set(SALLES.filter(s => s.genre === "exterieur").map(s => s.id));
/** Does the room have a ceiling? (An open-air space has none.) */
export const aPlafond = id => possede(HAUTEURS, id) && !DEHORS.has(id);
/** The kind of a room (contenu | transit | exterieur), or undefined for an id that is none. */
export const genreSalle = id => { const s = SALLES.find(e => e.id === id); return s && s.genre; };
/** How far a room is from the entrance, 0 (the entrance room) to 1 (the farthest), by the doors: what `u` of seuil() interpolates. */
export const rangSalle = id => possede(GRAPHE.rang, id) ? GRAPHE.rang[id] : 1;

/** The height of a room's ceiling (the old walls' height for an id the table does not know). */
export const hauteurSalle = id => possede(HAUTEURS, id) ? HAUTEURS[id] : MURS_HAUT;

/** The id of the room a point is in (the walls' lines included, as salleEn of batiment.js), or null; no allocation. */
function salleDe(x, z) {
  for (let i = 0; i < SALLES.length; i++) { const s = SALLES[i]; if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.id; }
  return null;
}

/** The room (its id) a point is strictly inside, or null: the walls' lines belong to none. */
const salleStricte = (x, z) => { const s = SALLES.find(e => x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1); return s ? s.id : null; };

/**
 * The height of a wall [x0, z0, x1, z1]: that of the tallest room it touches on either side (an outer wall: that of its
 * room); an open-air space counts only when no built room touches the wall. Read along the whole wall, at half a metre from its line, so a long wall between two rooms takes the taller.
 * Also takes the wall as one array, hauteurMur(MURS[3]), or as an object with x0, z0, x1, z1 (a door of PORTES:
 * hauteurMur(PORTES[i])). A number that is not one (NaN, undefined, a null, a string) throws. It answers the old 4.2 (MURS_HAUT)
 * only for a wall of no length or a wall that touches no room; no wall of the plan is either.
 */
export function hauteurMur(x0, z0, x1, z1) {
  if (Array.isArray(x0)) [x0, z0, x1, z1] = x0;
  else if (x0 !== null && typeof x0 === "object") ({ x0, z0, x1, z1 } = x0);
  if (![x0, z0, x1, z1].every(Number.isFinite)) throw new TypeError("hauteurMur: needs a wall [x0, z0, x1, z1], an object { x0, z0, x1, z1 } or four finite numbers");
  const L = Math.hypot(x1 - x0, z1 - z0);
  if (!(L > 0)) return MURS_HAUT;
  const n = Math.max(1, Math.ceil(L / 0.5)), nx = -(z1 - z0) / L, nz = (x1 - x0) / L, ECART = 0.5;
  let haut = -1, dehors = -1;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
    for (const side of [1, -1]) {
      const id = salleStricte(px + nx * ECART * side, pz + nz * ECART * side);
      if (!id) continue;
      if (DEHORS.has(id)) dehors = Math.max(dehors, hauteurSalle(id)); else haut = Math.max(haut, hauteurSalle(id));
    }
  }
  return haut >= 0 ? haut : dehors >= 0 ? dehors : MURS_HAUT;
}

/** The height of each wall of batiment.js, in the same order as MURS (rendu.js draws each at its height). */
export const HAUTEURS_MURS = Object.freeze(MURS.map(m => hauteurMur(m)));

/**
 * The height of the wall each door stands in, in the same order as PORTES: 7.0 for Aether's, 5.6 for the four side doors
 * (the hall's side is the taller). The lintel over a door (rendu.js: from PORTE_HAUT up) rises to this height, so that no gap
 * stays open between it and the wall beside it. The door's own frame (its lines) stays at PORTE_HAUT.
 */
export const HAUTEURS_PORTES = Object.freeze(PORTES.map(p => hauteurMur(p.x0, p.z0, p.x1, p.z1)));

// ---------- Volumes (the inside of each room, in cubic metres; the sound reads them) ----------
export const VOLUMES = Object.freeze(Object.fromEntries(SALLES.map(s => [s.id, Math.round((s.x1 - s.x0) * (s.z1 - s.z0) * hauteurSalle(s.id) * 100) / 100])));
export const volumeSalle = id => possede(VOLUMES, id) ? VOLUMES[id] : undefined;

// ---------- The threshold: one function of depth, for the light, the air, the reverberation and the fade of the volumes ----------
// Across the plane of a door, from 2.25 m before to 2.25 m after: u goes from 0 (the hall) to 1 (the room), continuous and
// monotone. Beside the door's line (more than half its width plus 1 m from its axis) u is 0 in the hall and 1 in the room:
// the change from one to the other is smoothed over the next 1.5 m so that nothing jumps where one can walk.
// The half-depth is the plan's (seuils.demi_m, and for a small room its own: the vestibule, 3.4 m deep, has 1.36 m, so that the room keeps a pure
// middle; a door takes the smaller of its two rooms'), 2.25 m when the plan says none (D170 (d) 239).
export const SEUIL = Object.freeze({ demi: 2.25, lateral: 1.0, fondu: 1.5 });
const demiSeuil = id => {
  const s = DERIVE.seuils, e = s && s.par_espace && Object.prototype.hasOwnProperty.call(s.par_espace, id) ? s.par_espace[id].demi_m : undefined;
  const v = Number.isFinite(e) ? e : s && Number.isFinite(s.demi_m) ? s.demi_m : SEUIL.demi;
  return v >= 0.3 && v <= 6 ? v : SEUIL.demi;                      // a value that cannot be a threshold is today's
};

// The doors are those of the graph of the rooms (batiment.js GRAPHE.portes, in the order of PORTES): each joins two rooms, `de` and
// `vers`, any two; its normal (nx, nz) points from `de` into `vers`. A point in a room feels the doors of ITS room, and each says how
// close the point is to the room on its other side.
const PLANS = GRAPHE.portes.map((p, k) => {
  const largeur = p.largeur;
  return {
    id: PORTES[k].id, de: p.de, vers: p.vers, mx: p.mx, mz: p.mz, nx: p.nx, nz: p.nz, tx: -p.nz, tz: p.nx, largeur, bord: largeur / 2 + SEUIL.lateral,
    rangDe: GRAPHE.rang[p.de], rangVers: GRAPHE.rang[p.vers], demi: Math.min(demiSeuil(p.de), demiSeuil(p.vers)),
  };
});
// A door needs the crossfade of its doorway only when another door of one of its two rooms (not between the same two) is near enough
// to be felt from it: otherwise the two views are the same already (today's plan: one door between two rooms, never near another).
for (const d of PLANS) {
  d.melange = PLANS.some(e => e !== d && (e.de === d.de || e.de === d.vers || e.vers === d.de || e.vers === d.vers)
    && !((e.de === d.de && e.vers === d.vers) || (e.de === d.vers && e.vers === d.de))
    && Math.hypot(e.mx - d.mx, e.mz - d.mz) < d.bord + e.bord + SEUIL.fondu);
}
/** The room the threshold depth u counts from: the entrance room (u = 0 there, and 1 in the rooms farthest from it by the doors). */
const SALLE_ENTREE = GRAPHE.ids.find(id => GRAPHE.rang[id] === 0) || GRAPHE.ids[0];

// Work objects, made once: seuil, airEn and the sound's reads call poids() on every frame, and nothing here is allocated per
// call. They are private and used within one synchronous call (never kept by a caller): lectures() fills LECT/LISTE and
// poids() fills PESEE and RES, and whoever reads them reads them at once.
const LECT = PLANS.map(d => ({ porte: d, s: 0, m: 0, core: 0, v: 0 }));
const LISTE = [];
const LEC = { de: null, n: 0, meilleure: null };
const PESEE = Array.from({ length: 2 * PLANS.length + 2 }, () => ({ id: "", w: 0 }));
const VUE_A = { n: 0, u: 0, ids: [], w: [] }, VUE_B = { n: 0, u: 0, ids: [], w: [] };   // the two views of a doorway, while they are mixed
const RES = { de: null, u: 0, meilleure: null, n: 0 };

// What each door says of a point: s (signed distance to the door's plane: negative on the side of `de`), m (how much the point is in
// front of the door, 1 to 0), core (the depth function along the axis: 0 deep in `de`, 1 deep in `vers`), for the doors that matter
// to the point: those of its room (a point off every room feels them all).
function lectures(x, z, force) {
  const de = force || salleDe(x, z);
  let n = 0;
  for (let k = 0; k < PLANS.length; k++) {
    const d = PLANS[k];
    if (de && de !== d.de && de !== d.vers) continue;          // a room feels its own doors only
    const dx = x - d.mx, dz = z - d.mz, l = LECT[k];
    l.s = dx * d.nx + dz * d.nz;
    l.m = 1 - lisse((Math.abs(dx * d.tx + dz * d.tz) - d.bord) / SEUIL.fondu);
    l.core = lisse((l.s + d.demi) / (2 * d.demi));
    LISTE[n++] = l;
  }
  LISTE.length = n;
  // The door the point is nearest to (by the depth of its plane), among those it is in front of.
  let meilleure = null;
  for (let k = 0; k < n; k++) {
    const l = LISTE[k];
    if (l.m > 0 && (!meilleure || Math.abs(l.s) < Math.abs(meilleure.s) - 1e-9 || (Math.abs(Math.abs(l.s) - Math.abs(meilleure.s)) <= 1e-9 && l.m > meilleure.m))) meilleure = l;
  }
  LEC.de = de; LEC.n = n; LEC.meilleure = meilleure;
  return LEC;
}

// The weights of the rooms at a point: PESEE[0..RES.n - 1] = { id, w } adding up to 1, and the threshold depth u that goes with them.
// A point in a room has its own room and, for each of its doors, the room on the other side, at the weight of how close the point
// is to that door (the doors' weights are brought back to 1 if they add up to more). u is the weights' mean of the rooms' ranks
// (rangSalle: 0 for the entrance room, 1 for the farthest), so it is continuous wherever the weights are, and for a plan with a
// hall in the middle and a door to each room it is what it has always been: 0 in the hall, 1 in a room.
function vue(x, z, force) {
  const { de, n, meilleure } = lectures(x, z, force);
  RES.de = de; RES.meilleure = meilleure;
  if (de) {
    let somme = 0;
    for (let k = 0; k < n; k++) { const l = LISTE[k]; l.v = l.m * (de === l.porte.de ? l.core : 1 - l.core); somme += l.v; }
    const echelle = somme > 1 ? 1 / somme : 1, propre = 1 - Math.min(1, somme);
    PESEE[0].id = de; PESEE[0].w = propre;
    let c = 1, u = propre * GRAPHE.rang[de];
    for (let k = 0; k < n; k++) {
      const l = LISTE[k], v = l.v;
      if (v > 0) {
        const aDe = de === l.porte.de, w = v * echelle;
        PESEE[c].id = aDe ? l.porte.vers : l.porte.de; PESEE[c].w = w; c++;
        u += w * (aDe ? l.porte.rangVers : l.porte.rangDe);
      }
    }
    RES.u = u; RES.n = c;
  } else if (meilleure) {
    const u = meilleure.core, d = meilleure.porte;
    PESEE[0].id = d.de; PESEE[0].w = 1 - u; PESEE[1].id = d.vers; PESEE[1].w = u;
    RES.u = (1 - u) * d.rangDe + u * d.rangVers; RES.n = 2;
  } else {
    PESEE[0].id = SALLE_ENTREE; PESEE[0].w = 1;
    RES.u = 0; RES.n = 1;
  }
  return RES;
}

// In a doorway the point is on the line two rooms share, and each room feels its own doors: two views that agree only when the rooms
// have no other door near. In front of a door the two are crossfaded over the thickness of the wall (ZONE on each side of the shared
// line): the weights are those of the room the point is in, deep inside it, and halfway between the two views on the line, so that
// nothing jumps where one walks through a door. Beside the door, and in a wall, it is the room's own view, as it has always been.
const ZONE = 0.3;
function copie(v) { v.n = RES.n; v.u = RES.u; for (let k = 0; k < RES.n; k++) { v.ids[k] = PESEE[k].id; v.w[k] = PESEE[k].w; } }
function poids(x, z) {
  let a = null, b = null, pa = 0, pb = 0;      // the two rooms the point is deepest in (a wall's thickness counts as inside), and how deep
  for (let i = 0; i < SALLES.length; i++) {
    const s = SALLES[i], p = Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z) + ZONE;
    if (p <= 0) continue;
    if (p > pa) { b = a; pb = pa; a = s; pa = p; } else if (p > pb) { b = s; pb = p; }
  }
  if (!b) return vue(x, z, null);
  // How much a door between the two rooms is in front of the point (1 in its width, 0 beside it): the crossfade is only where one can pass.
  let g = 0;
  for (let k = 0; k < PLANS.length; k++) {
    const d = PLANS[k];
    if (!d.melange) continue;
    if (!((d.de === a.id && d.vers === b.id) || (d.de === b.id && d.vers === a.id))) continue;
    g = Math.max(g, 1 - lisse((Math.abs((x - d.mx) * d.tx + (z - d.mz) * d.tz) - d.bord) / SEUIL.fondu));
  }
  const dedans = salleDe(x, z) === b.id ? 1 : 0;
  const t = dedans + g * (lisse(pb / (pa + pb)) - dedans);   // 0 in A, 1 in B; in front of a door a half on their line, elsewhere the room's own
  if (t < 0.5) { vue(x, z, b.id); copie(VUE_B); vue(x, z, a.id); copie(VUE_A); } else { vue(x, z, a.id); copie(VUE_A); vue(x, z, b.id); copie(VUE_B); }
  let c = 0;
  for (const [v, k] of [[VUE_A, 1 - t], [VUE_B, t]]) {
    for (let i = 0; i < v.n; i++) {
      let j = 0;
      while (j < c && PESEE[j].id !== v.ids[i]) j++;
      if (j === c) { PESEE[c].id = v.ids[i]; PESEE[c].w = 0; c++; }
      PESEE[j].w += v.w[i] * k;
    }
  }
  RES.u = VUE_A.u * (1 - t) + VUE_B.u * t; RES.n = c; RES.de = salleDe(x, z);
  return RES;
}

/**
 * The depth of the threshold at a point: { porte, de, vers, u }. `porte` is the id of the door the point is in front of:
 * null when the point is more than 2.25 m from the door's plane, OR outside the door's lateral band (half its width plus
 * 1 m, faded over 1.5 m: in Aether, a point 9 m to the side of its door has none even half a metre from the wall's plane).
 * `de` is the room the point is in (null off the plan), `vers` the room on the other side of that door (from a door's `de`
 * side its `vers`, and the other way; today's plan: the room from the hall, the hall from a room), `u` the depth, 0 in the entrance
 * room to 1 in the rooms farthest from it by the doors (today's plan: 0 in the hall, 1 in a room). Only `u` is continuous: `porte` may change
 * name (jeux to mondes along the hall's wall) or fall to null where `u` does not move.
 * With `sortie` (an object made once), the answer is written into it and returned: no allocation.
 */
export function seuil(x, z, sortie) {
  const { de, u, meilleure } = poids(x, z), o = sortie || { porte: null, de: null, vers: null, u: 0 };
  o.de = de; o.u = u;
  if (!meilleure || Math.abs(meilleure.s) >= meilleure.porte.demi) { o.porte = null; o.vers = null; return o; }   // out of the band: in front of no door
  o.porte = meilleure.porte.id;
  o.vers = de && de === meilleure.porte.vers ? meilleure.porte.de : meilleure.porte.vers;
  return o;
}

/**
 * The weights of the rooms at a point, the ones seuil() and airEn() mix: { n, ids, w }, ids[0..n - 1] the rooms (the point's own first,
 * then the room on the other side of each door it feels; a room that two doors lead to is listed once per door) and w[0..n - 1] their
 * weights, which add up to 1. With `sortie` ({ n, ids: [], w: [] } made once) it writes into it and allocates nothing. The sound's
 * reads (poidsSalles of acoustique.js, in the lot of the sound that reads this file) are these weights.
 */
export function poidsEn(x, z, sortie) {
  const { n } = poids(x, z), o = sortie || { n: 0, ids: [], w: [] };
  o.n = n;
  for (let k = 0; k < n; k++) { o.ids[k] = PESEE[k].id; o.w[k] = PESEE[k].w; }
  return o;
}

// ---------- The air of each room ----------
// The fog is the colour the screen is cleared with plus, at most, 6/255 per channel in the hue of the room's lamp: black
// stays black at 40 m. The density is the fog's (rendu.js: exp(-dens^2 d^2)), never above 0.055, so a sign read at 8 m stays legible.
// The clear colour and the fog are ONE colour: once a room is tinted, rendu.js MUST clear the frame (gl.clearColor) with the
// same airEn(...).fog it gives uFog, every frame, so that through an opening the edge of the image is the fog and not a plain
// BG (IMMERSION-musee.md, track 7: the fog colour equals the clear colour). It does not yet (wired with the light, the air is put
// off): today rendu.js clears with BG and gives BG to uFog; the test of this lot refuses a rendu.js that calls airEn and still
// clears with BG. The lowest tier keeps today's image: airPlat().
// STARTING VALUES, to be judged on the real GPU (the hall's 0.038 replaces today's 0.042; at tier 0 it is airPlat()).
// A plan that gives its air (`air`: one density per space, D170 (d) 221) is read as it says. A plan that does not (today's, and the drafts) takes
// the six rooms of the site by name, which have their own; any other room takes its kind's: a passage or a gallery 0.05, an open-air space 0.02
// (the air outside). A room that a plan with an `air` does not name takes its kind's too.
const DENSITES_SALLES = { hall: 0.038, aether: 0.028, jeux: 0.05, mondes: 0.05, ecriture: 0.05, photographie: 0.055 };
const DENSITES_GENRE = { contenu: 0.05, transit: 0.05, exterieur: 0.02 };
const AIR_PLAN = DERIVE.air;
const densiteDuPlan = id => AIR_PLAN && possede(AIR_PLAN, id) && typeof AIR_PLAN[id] === "number" && Number.isFinite(AIR_PLAN[id]) && AIR_PLAN[id] >= 0 ? AIR_PLAN[id] : undefined;
export const DENSITE_MAX = 0.055;
// DENSITES is what is served: a density above DENSITE_MAX (a sign read at 8 m would not be legible) is brought down to it here, where it can be read, not further on (D170 (d) 239).
export const DENSITES = Object.freeze(Object.fromEntries(SALLES.map(s => [s.id, Math.min(DENSITE_MAX, densiteDuPlan(s.id) ?? (!AIR_PLAN && possede(DENSITES_SALLES, s.id) ? DENSITES_SALLES[s.id] : DENSITES_GENRE[s.genre] || 0.05))])));
export const TEINTE_MAX = 6 / 255;
/** The density the museum has always had (rendu.js: DENS), the same in every room. */
export const DENSITE_AUJOURDHUI = 0.042;
/** Today's air, the same everywhere: { dens: 0.042, fog: BG }. What the lowest tier gives to the image. Frozen. */
export const AIR_AUJOURDHUI = Object.freeze({ dens: DENSITE_AUJOURDHUI, fog: BG });

/**
 * Today's air (the lowest tier): the same density and the same fog as rendu.js has always used, in every room, whatever the
 * point, and seuil() is not read. Without argument it returns the frozen AIR_AUJOURDHUI; with `sortie` ({ dens, fog: [r, g, b] }
 * made once, with an array `fog` of its own) it writes into it and returns it. A `fog` that is frozen or is not an array (the one
 * of AIR_AUJOURDHUI is BG, frozen) is replaced by a fresh array in `sortie`: BG is never written.
 */
export function airPlat(sortie) {
  if (!sortie) return AIR_AUJOURDHUI;
  sortie.dens = DENSITE_AUJOURDHUI;
  if (!Array.isArray(sortie.fog) || Object.isFrozen(sortie.fog)) sortie.fog = [0, 0, 0];
  for (let i = 0; i < 3; i++) sortie.fog[i] = BG[i];
  return sortie;
}

const densite = id => Math.min(DENSITE_MAX, possede(DENSITES, id) ? DENSITES[id] : DENSITES.hall === undefined ? DENSITE_AUJOURDHUI : DENSITES.hall);
const canal = (t, i) => Math.min(1, Math.max(0, +t[i] || 0));
/** The tint of a room read in `teintes` ({ roomId: [r, g, b] }), by the table's own keys: the array, or null. */
const teinteDe = (teintes, id) => teintes && possede(teintes, id) && teintes[id] ? teintes[id] : null;
/** What the lamp's hue adds to channel i of the fog: at most 6/255 on the strongest channel, 0 without a tint. */
function ajout(t, i) {
  if (!t) return 0;
  const haut = Math.max(canal(t, 0), canal(t, 1), canal(t, 2));
  return haut > 0 ? TEINTE_MAX * canal(t, i) / haut : 0;
}

/**
 * The air of a room: { dens, fog: [r, g, b] }. `teintes` is a table { roomId: [r, g, b] } (0 to 1) of the rooms' lamps,
 * read from the CSS tokens by rendu.js; only its hue is used, so a room without one has the plain clear colour.
 */
export function air(idSalle, teintes) {
  const t = teinteDe(teintes, idSalle);
  return { dens: densite(idSalle), fog: [BG[0] + ajout(t, 0), BG[1] + ajout(t, 1), BG[2] + ajout(t, 2)] };
}

/**
 * The air at a point: the airs of the two rooms of the threshold, mixed by the weights of seuil() (the same u).
 * With `sortie` ({ dens, fog: [r, g, b] }, made once, its `fog` an array of its own, never BG's), the answer is written into it and
 * returned: no allocation. A frozen `fog` (a copy of AIR_AUJOURDHUI) is replaced by a fresh array.
 */
export function airEn(x, z, teintes, sortie) {
  const { n } = poids(x, z), o = sortie || { dens: 0, fog: [0, 0, 0] };
  if (sortie && (!Array.isArray(o.fog) || Object.isFrozen(o.fog))) o.fog = [0, 0, 0];
  let dens = 0, f0 = 0, f1 = 0, f2 = 0;
  for (let k = 0; k < n; k++) {
    const { id, w } = PESEE[k];
    if (!(w > 0)) continue;
    const t = teinteDe(teintes, id);
    dens += w * densite(id);
    f0 += w * (BG[0] + ajout(t, 0)); f1 += w * (BG[1] + ajout(t, 1)); f2 += w * (BG[2] + ajout(t, 2));
  }
  o.dens = dens; o.fog[0] = f0; o.fog[1] = f1; o.fog[2] = f2;
  return o;
}
