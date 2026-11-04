// The light of the place (the tier 1 and 2 drawing, rendu-lieu.js): where each lamp of the museum hangs, what it lights,
// how strong; what each room's floor is made of (the same floors the sound already hears, acoustique.js); what stands on
// the floor and darkens it around its foot; the walls each floor meets. Data only: no DOM, no GL, no clock, so Node can
// run it (_outils/qa/lieu-2026-11-01/mesure/modules.mjs). Units are metres, x to the east, z to the south, y up.
//
// Colours are LINEAR (the drawing works in linear light and tone-maps at the end): a `teinte` names a token of styles.css 02
// (sRGB), which the drawing reads and linearises; `blanc` mixes it with a white of that temperature (0: the tint alone).
// Intensities are in the drawing's own unit (the irradiance a lamp of 1 gives at 1 m is 1); the ranges end each lamp's reach
// smoothly (no lamp lights past its range, so a room never pays for a lamp it cannot see).
import * as BAT from "./batiment.js?v=20261103-r1";
import { analyserPlan, CODE_SOL as CODE_SOL_PLAN } from "./lieu-salles.js?v=20261103-r1";
import { HAUTEURS } from "./lieu.js?v=20261103-r1";

const { SALLES, MURS, OEUVRES, MEUBLES, PORTES, PLAN_D_AUJOURDHUI: AUJ } = BAT;
// Two paths (D170 (d) 200): the plan of today keeps its tables below (written by hand, room by room, and tested against their snapshot);
// any other plan is read, room by room, by lieu-salles.js (analyserPlan) and lampesDePlan, at the end of this file.
const PLAN = AUJ ? null : analyserPlan(BAT);

const DEG = Math.PI / 180;
const gel = o => Object.freeze(o);
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------- Whites ----------
export const BLANCS = gel({
  chaud: gel([1.0, 0.78, 0.56]),     // ~3000 K: the lectern's lamp, the shelves
  neutre: gel([1.0, 0.9, 0.8]),      // ~3500 K: the spots on the works
  froid: gel([0.78, 0.84, 1.0]),     // the night through Aether's oculus
  rose: gel([1.0, 0.86, 0.9]),       // the hall: white with the site's pink in it
});

const CORNICHE_TEINTE = gel({ ciel: "--dim", chaud: "#ffc78f", rouge: "#ff3a2a" });   // only for the checks that ask a cove its hue; the drawing reads the cove's light itself (C6)

// ---------- The floors, the ones the sound hears (acoustique.js ACOUSTIQUE[id].sol) ----------
// pierre: a dark polished stone in slabs, its joints a metre apart and a brass inlay every four (the grid of the museum,
// now in the floor's own matter); beton: a polished dark concrete, saw-cut every two metres; carrelage: dark glazed tiles,
// 30 cm, glossy; parquet: dark oak boards. The rug of Game Development (acoustique.js TAPIS) lies on its concrete.
// The sound's switch (acoustique.js SOLS_VARIES, D170 (d) 64) turns both: if the listening says stone everywhere but the rug,
// this table says "pierre" in every room too; the bench of the place compares the two in the middle of each room (solEn).
export const SOLS = gel(AUJ ? { hall: "pierre", aether: "beton", jeux: "beton", mondes: "pierre", photographie: "carrelage", ecriture: "parquet" } : Object.fromEntries(PLAN.salles.map(s => [s.id, s.sol])));
export const CODE_SOL = CODE_SOL_PLAN;   // 0 to 3 keep their meaning; the others are the plan's (lieu-salles.js)
export const TAPIS = gel(AUJ ? [14.4, 1.6, 16.9, 4.6] : [0, 0, 0, 0]);   // acoustique.js TAPIS, the same rectangle (the bench compares them)

// ---------- Exposure: the eye opens in the dark rooms (the drawing eases toward it, about a second) ----------
// A room the eye opens less in, so that its own light (the screen of Game Development) stays the one bright point (D170 (d) 337).
const AJUSTE_EXPOSITION = gel({ jeux: 0.88, photographie: 1.1, ecriture: 1.08 });
export const EXPOSITION = gel(AUJ ? { hall: 1.0, aether: 1.0, jeux: 1.25, mondes: 1.25, photographie: 1.5, ecriture: 1.35 } : Object.fromEntries(PLAN.salles.map(s => [s.id, s.exposition * (AJUSTE_EXPOSITION[s.id] ?? 1)])));

// ---------- Ambient: the light that comes from everywhere (bounces), per room, linear ----------
// The ambient lieu-salles.js gives each room, corrected room by room (D170 (d) 361): the darkroom's was lowered with its exposure and lost its tiles and bricks.
// The drawing reads it through ambianteDe (rendu-lieu.js); the plan of today keeps its own table below.
const AJUSTE_AMBIANTE = gel({ photographie: gel([4, 3.5, 3]), ecriture: gel([2, 1.7, 1.2]) });
// The lamps the plan hangs in a room, stronger or weaker (D170 (d) 362): the writing room's oak lost its light when its floor was made matt; its own lamps give some back.
const FORCE_DECOR = gel({ ecriture: 1.5 });
export const ambianteDe = s => (AJUSTE_AMBIANTE[s.id] ? s.ambiante.map((v, i) => v * AJUSTE_AMBIANTE[s.id][i]) : s.ambiante);

export const AMBIANTE = gel(!AUJ ? Object.fromEntries(PLAN.salles.map(s => [s.id, gel(s.ambiante)])) : {
  hall: gel([0.020, 0.016, 0.021]), aether: gel([0.014, 0.014, 0.020]), jeux: gel([0.010, 0.013, 0.013]),
  mondes: gel([0.013, 0.012, 0.017]), photographie: gel([0.012, 0.0016, 0.001]), ecriture: gel([0.016, 0.011, 0.008]),
});
// The cove of each room: a hidden strip along the top of its walls, in the room's hue, that washes them from the ceiling down
// (the site's colour of the room, as a light and not as a painted line). `k` is its strength at the top of the wall.
export const CORNICHE = gel(!AUJ ? Object.fromEntries(PLAN.salles.map(s => [s.id, gel(s.corniche ? { ...s.corniche, teinte: CORNICHE_TEINTE[s.corniche.lumiere] } : { teinte: "--accent", k: 0 })])) : {
  hall: gel({ teinte: "--accent", k: 0.9 }), aether: gel({ teinte: "--acc-aether", k: 0.6 }), jeux: gel({ teinte: "--acc-games", k: 0.7 }),
  mondes: gel({ teinte: "--acc-worlds-text", k: 0.7 }), photographie: gel({ teinte: "#ff3a2a", k: 0.35 }), ecriture: gel({ teinte: "--acc-writing", k: 0.6 }),
});

// ---------- The lamps ----------
// A spot: from p, toward `vise` (a point it aims at) or straight down; `angle`: [the full beam's half angle, the edge's]
// in degrees. A point: p alone. `appareil`: what is seen of it — "rail" (a can on a short track), "encastre" (a disc in
// the ceiling), "suspension" (a shade on its cord), null (nothing: a door's spill, a strip hidden behind a screen).
const spot = (salle, id, p, vise, [dedans, bord], I, portee, couleur, appareil = "rail") =>
  ({ salle, id, type: "spot", p, dir: norm(vise ? [vise[0] - p[0], vise[1] - p[1], vise[2] - p[2]] : [0, -1, 0]), dedans, bord, I, portee, couleur, appareil });
const point = (salle, id, p, I, portee, couleur, appareil = null) => ({ salle, id, type: "point", p, I, portee, couleur, appareil });
const T = (teinte, blanc = 0, chaleur = "neutre") => ({ teinte, blanc, chaleur });

const H = HAUTEURS;
const C = [0, -11];                                     // the map of Aether
const vitrines = OEUVRES.filter(o => o.salle === "aether" && o.type === "vitrine");

export const LAMPES = gel(!AUJ ? [] : [
  // ---- The hall: a great light from above, the title over Aether's door, the side walls and their doors, the hanzi.
  spot("hall", "hall-grand", [0, H.hall - 0.12, 6.2], null, [22, 64], 26, 15, BLANCS.rose, "encastre"),
  spot("hall", "hall-titre", [0, H.hall - 0.15, 2.4], [0, 4.0, 0.15], [20, 46], 4, 7, BLANCS.neutre),
  spot("hall", "hall-ouest", [-5.3, H.hall - 0.15, 6.0], [-7.85, 2.6, 6.0], [20, 52], 10, 8, BLANCS.rose),
  spot("hall", "hall-est", [5.3, H.hall - 0.15, 6.0], [7.85, 2.6, 6.0], [20, 52], 10, 8, BLANCS.rose),
  spot("hall", "hall-sud", [0, H.hall - 0.15, 9.6], [0, 3.0, 11.85], [18, 38], 18, 7, BLANCS.rose),
  // What the rooms spill into the hall through their doors (lit from the room's side: the hall's face of the wall stays dark).
  point("hall", "fuite-aether", [0, 2.1, -0.9], 3.2, 7, T("--acc-aether", 0.25)),
  point("hall", "fuite-jeux", [8.9, 1.6, 3.1], 1.1, 4, T("--acc-games", 0.2)),
  point("hall", "fuite-mondes", [8.9, 1.6, 9.6], 1.1, 4, T("--acc-worlds-text", 0.2)),
  point("hall", "fuite-photographie", [-8.9, 1.6, 3.1], 1.3, 4, T("#ff3a2a", 0)),
  point("hall", "fuite-ecriture", [-8.9, 1.6, 9.6], 1.0, 4, T("--acc-writing", 0.3, "chaud")),

  // ---- Aether: the night through the oculus on the map; a narrow spot on each showcase; the panels washed; the hall's spill.
  spot("aether", "oculus", [C[0], H.aether + 0.6, C[1]], null, [14, 40], 70, 14, BLANCS.froid, null),
  ...vitrines.map(o => {
    const p = [o.x + (C[0] - o.x) * 0.36, H.aether - 0.2, o.z + (C[1] - o.z) * 0.36];
    return spot("aether", `vitrine-${o.id}`, p, [o.x, 1.45, o.z], [8, 17], 52, 10, BLANCS.neutre);
  }),
  spot("aether", "trajectoire", [0, H.aether - 0.2, -18.2], [0, 2.1, -21.8], [16, 50], 15, 10, BLANCS.neutre),
  spot("aether", "murs-ouest", [-8.4, H.aether - 0.2, -11.25], [-11.8, 2.0, -11.25], [18, 56], 15, 10, BLANCS.neutre),
  spot("aether", "murs-est", [8.4, H.aether - 0.2, -11.25], [11.8, 2.0, -11.25], [18, 56], 15, 10, BLANCS.neutre),
  point("aether", "fuite-hall", [0, 1.9, 0.9], 2.4, 6, T("--accent", 0.45)),

  // ---- Game Development: the screen lights the one who sits; its strip behind; the PC's glass; a low lamp; the panels.
  spot("jeux", "ecran", [16.33, 1.25, 3.1], [14.2, 0.9, 3.1], [30, 72], 2.6, 4.2, T("--acc-games", 0.55), null),
  point("jeux", "bandeau-ecran", [16.78, 1.3, 3.1], 1.5, 2.3, T("--acc-games", 0)),
  point("jeux", "bandeau-bureau", [16.35, 0.32, 3.1], 0.75, 1.8, T("--acc-worlds", 0)),
  point("jeux", "tour", [15.86, 0.3, 4.43], 0.8, 1.5, T("--acc-games", 0.1)),
  spot("jeux", "bureau", [14.9, H.jeux - 0.05, 3.1], null, [24, 52], 7, 5, BLANCS.chaud, "encastre"),
  spot("jeux", "panneau-jeux", [11.4, H.jeux - 0.08, 1.7], [11.4, 1.8, 0.15], [18, 56], 3, 5, BLANCS.neutre),
  spot("jeux", "panneau-souhaits", [11.4, H.jeux - 0.08, 4.5], [11.4, 1.8, 6.05], [18, 56], 3, 5, BLANCS.neutre),
  point("jeux", "fuite-hall", [7.1, 1.7, 3.1], 1.4, 4, T("--accent", 0.6)),

  // ---- Mondes: the model under its spot; Libera's showcase; two low lamps; the hall's spill.
  spot("mondes", "maquette", [12.8, H.mondes - 0.08, 9.6], null, [16, 36], 13, 6, BLANCS.neutre),
  spot("mondes", "libera", [14.5, H.mondes - 0.08, 10.9], [15.7, 1.45, 12.0], [9, 20], 11, 5, BLANCS.neutre),
  spot("mondes", "mondes-1", [10.4, H.mondes - 0.05, 8.0], null, [26, 58], 3.2, 5, T("--acc-worlds-text", 0.75), "encastre"),
  spot("mondes", "mondes-2", [15.6, H.mondes - 0.05, 7.6], null, [26, 58], 3.2, 5, T("--acc-worlds-text", 0.75), "encastre"),
  point("mondes", "fuite-hall", [7.1, 1.7, 9.6], 1.4, 4, T("--accent", 0.6)),

  // ---- Photographie: the darkroom's only light, red, and what the hall lets in.
  spot("photographie", "inactinique", [-16.66, 2.46, 3.1], [-12.0, 1.0, 3.1], [40, 80], 4, 9, T("#ff3a2a", 0), null),
  point("photographie", "inactinique-pres", [-16.55, 2.3, 3.1], 1.6, 3.2, T("#ff3a2a", 0)),
  point("photographie", "fuite-hall", [-7.1, 1.7, 3.1], 1.1, 4, T("--accent", 0.6)),

  // ---- Écriture: the lamp over the lectern, the shelves' strips, the hall's spill.
  spot("ecriture", "lampe", [-12.2, 1.86, 9.6], null, [24, 56], 2.6, 4, BLANCS.chaud, "suspension"),
  point("ecriture", "abat-jour", [-12.2, 1.96, 9.6], 0.6, 5, BLANCS.chaud),
  point("ecriture", "rayons-ouest", [-16.15, 1.5, 9.6], 1.1, 3.2, BLANCS.chaud),
  point("ecriture", "rayons-sud", [-12.7, 1.5, 12.2], 1.1, 3.6, BLANCS.chaud),
  point("ecriture", "rayons-nord", [-12.7, 1.5, 7.0], 1.1, 3.6, BLANCS.chaud),
  point("ecriture", "fuite-hall", [-7.1, 1.7, 9.6], 1.2, 4, T("--accent", 0.6)),
].map(gel));   // (the plan of today's lamps; any other plan: lampesDePlan below)

/** The lamps of a room, in the table's order (the drawing keeps the first N its tier allows: the list is by importance). */
export const lampesDe = id => LAMPES.filter(l => l.salle === id);

// ---------- What stands on the floor (its foot darkens the floor around it) ----------
// A rectangle [x0, z0, x1, z1] or a circle { x, z, r }; `k` how dark under it (a desk on legs darkens less than a solid base).
const rect = (r, k = 0.55) => ({ type: "rect", cx: (r[0] + r[2]) / 2, cz: (r[1] + r[3]) / 2, hx: (r[2] - r[0]) / 2, hz: (r[3] - r[1]) / 2, k });
const rond = (x, z, r, k = 0.55) => ({ type: "rond", cx: x, cz: z, hx: r, hz: r, k });
export const OBSTACLES = gel(!AUJ ? Object.fromEntries(SALLES.map(s => [s.id, gel([])])) : {
  hall: gel([]),
  aether: gel([rond(C[0], C[1], 1.35, 0.6), ...vitrines.map(o => rond(o.x, o.z, 0.5, 0.55))].map(gel)),
  jeux: gel([rect(MEUBLES.bureau, 0.32), rect(MEUBLES.tour, 0.5), rond(15.25, 3.1, 0.3, 0.35)].map(gel)),
  mondes: gel([rect([11.7, 8.5, 13.9, 10.7], 0.6), rond(15.7, 12.0, 0.5, 0.55)].map(gel)),
  photographie: gel([rect(MEUBLES.paillasse, 0.6)].map(gel)),
  ecriture: gel([rect(MEUBLES.rayonsO, 0.5), rect(MEUBLES.rayonsS, 0.5), rect(MEUBLES.rayonsN, 0.5), rond(-12.2, 9.6, 0.3, 0.4)].map(gel)),
});

// ---------- The walls each floor meets (their centre lines, as in batiment.js), for the dark of the floor's edges ----------
// A wall belongs to a room when it lies on the room's outline: on one of its four sides, overlapping it.
const SUR = 1e-6;
function mursDe(s) {
  const out = [];
  for (const [x0, z0, x1, z1] of MURS) {
    if (z0 === z1 && (Math.abs(z0 - s.z0) < SUR || Math.abs(z0 - s.z1) < SUR)) {
      const a = Math.max(Math.min(x0, x1), s.x0), b = Math.min(Math.max(x0, x1), s.x1);
      if (b - a > SUR) out.push([a, z0, b, z1]);
    } else if (x0 === x1 && (Math.abs(x0 - s.x0) < SUR || Math.abs(x0 - s.x1) < SUR)) {
      const a = Math.max(Math.min(z0, z1), s.z0), b = Math.min(Math.max(z0, z1), s.z1);
      if (b - a > SUR) out.push([x0, a, x1, b]);
    }
  }
  return gel(out.map(gel));
}
export const MURS_DE = gel(Object.fromEntries(SALLES.map(s => [s.id, mursDe(s)])));
/** The doors a room opens through (its own, or all five for the hall): the floor stays light across them. */
export const PORTES_DE = gel(Object.fromEntries(SALLES.map(s => [s.id, gel(PORTES.filter(p => s.id === "hall" || p.vers === s.id).map(p => p.id))])));

// =====================================================================================================================================
// Any plan (D170 (d) 200 to 203): the lamps come from the plan, by rules (lampesDePlan), and the tables above come from lieu-salles.js.
// =====================================================================================================================================
/** The sky the place is drawn under (C3): one state, the blue hour with the lamps lit. The lot of the clock animates this object later.
 *  `horizon` is what the sky DRAWS (less pink, D170 (d) 339); `lumiere` is the light it lets in through windows and skylights (D170 (d) 360: the hall's plaster is warm, the sky outside is not). */
export const ETAT_CIEL = { zenith: [0.015, 0.04, 0.13], horizon: [0.28, 0.22, 0.26], lumiere: [0.36, 0.235, 0.205], etoiles: 1, nebuleuse: 0.2, soleil: null, allume: ["toujours", "couchant", "nuit"] };
/** C4: the soft reflection of the polished floors. False turns it off everywhere (the floors are then matte). */
export const REFLET_ACTIF = true;
const LAMPE_ROUGE = 1.8;   // the intensity of a safelight (D170 (d) 335 had 1.25: the tiles and the bricks went; 361 gives some back)
export const ROUGE_INACTINIQUE = gel([1, 0.085, 0.03]);   // a safelight's red-orange, linear (D170 (d) 335)

// ---------- The evening (C1, D170 (d) 390 to 399): which lamps are the evening's, and how the sky becomes light ----------
// The rooms whose lamps click on at the hour of the lamps (the plan: "les lampes du hall et de la galerie s'allument d'un seul coup", the passage's and Aether's brass
// lamps, the two lampposts of the court "avec la nuit"). The number is the group; the groups come on one after the other over 20 s (DELAI_SOIR_S, FONDU_SOIR_S):
// never a flicker, a lamp is either coming up or settled. The study, the library, the darkroom, the vestibule and the screens have no hour: they are lit from the start.
export const SOIR_SALLES = gel({ hall: 1, galerie: 2, passage: 3, aether: 4, cour: 5 });
export const DELAI_SOIR_S = gel([0, 0, 3, 5, 8, 12]);     // by group (1 to 5): when its ramp starts, in seconds after the click
export const FONDU_SOIR_S = 8, RAMPE_SOIR_S = 20;
/** The numbers of the light of the sky: all in one place, the drawing reads them (tuned on the card, never in the shader). */
export const REGLAGE_CIEL = gel({
  soleil: 12, rai: 4.2,                            // the light of a shaft's patch where it lands (the same on a near wall and on a far one: the shaft's strength follows the distance it flies)
                                       // the strength of the low sun on a surface that faces it (the table's unit, after the power of the lamps)
  soleilDepart: gel({ dir: gel([-0.9042, 0.2079, 0.3745]) }),   // toward the sun at 16:10 (12 degrees, 247.5 degrees from the north): only for the build's choices
  puits: gel({ jour: gel([1.5, 1.38, 1.17]), bleu: gel([0.4, 0.53, 0.8]), nuit: gel([0.5, 0.6, 0.8]) }),   // what the oculus and the skylights let down, by weight of the hour
  toit: gel({ facteur: 0.55, jour: gel([2.0, 1.25, 1.0]), nuit: gel([0.8, 0.95, 1.25]) }),   // what a skylight lets down: the oculus's light by 0.55, its day light tinted with the plan's warmth (the hall's plaster, 360) at the same luminance (1.39)
  fenetre: gel({ horizon: 0.45, zenith: 0.35, lune: gel([0.09, 0.1, 0.155]), chaleur: ETAT_CIEL.lumiere }),   // what a window lets in: the sky it looks at, and the moon of the night; `chaleur`: the warmth of the plan of today at the first hour (D170 (d) 360, 403)
  ambiance: gel({ ciel: 0.9, bleu: gel([0.05, 0.09, 0.22]), lune: gel([0.06, 0.068, 0.1]) }),               // the open air's own light: the sky (blue in the shade) and the moon
  corniche: 0.8,                                   // the cove "of the sky" takes the horizon's colour
  exposition: gel({ jour: 1.1, bleu: 1.0, lampes: 0.92 }),                   // the eye: the day lighter, the night deeper
  pluie: gel({ ciel: 0.75, soleil: 0.12, fenetre: 0.8, gris: 0.55 }),        // a rainy sky: less light, less sun, greyer
});
const lisse = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * The volumes the sun does not cross: each room that has a roof, its rectangle drawn in by 0.4 m (the walls' thickness: a point on a facade is not inside the room
 * next to it), up to its height. [{ id, x0, z0, x1, z1, h }].
 */
export function boitesDuBati(lieu) {
  return lieu.salles.filter(s => !s.dehors).map(s => ({ id: s.id, x0: s.x0 + 0.4, z0: s.z0 + 0.4, x1: s.x1 - 0.4, z1: s.z1 - 0.4, h: s.H }));
}
/**
 * How much of the sun reaches the point (x, y, z), looking toward the sun along (dx, dy, dz) (unit): 1 in the light, 0 in the shade, a soft edge of `pen` metres
 * of the ray's length inside a volume (what the shader does too). Allocation-free.
 */
export function ombreDuSoleil(boites, x, y, z, dx, dy, dz, pen = 0.35) {
  let lum = 1;
  const ix = Math.abs(dx) < 1e-6 ? 1e6 : 1 / dx, iy = Math.abs(dy) < 1e-6 ? 1e6 : 1 / dy, iz = Math.abs(dz) < 1e-6 ? 1e6 : 1 / dz;
  for (let i = 0; i < boites.length; i++) {
    const b = boites[i];
    const ax = (b.x0 - x) * ix, bx = (b.x1 - x) * ix, ay = (0 - y) * iy, by = (b.h - y) * iy, az = (b.z0 - z) * iz, bz = (b.z1 - z) * iz;
    const tN = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), tF = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
    if (tF <= 0.02) continue;
    const dedans = tF - Math.max(tN, 0);
    if (dedans <= 0) continue;
    lum = Math.min(lum, 1 - lisse(0, pen * (1 + 0.1 * Math.max(tN, 0)), dedans));
    if (lum <= 0) return 0;
  }
  return lum;
}

/**
 * The volumes that can shade a cell of the open air from the sun (at most `max`, the ones that shade it most): the sun's path is sampled (the bearings it takes between
 * 16:10 and the end of the evening, a few heights), nine points of the cell at five heights; a volume that stops the sun at any of them counts. [{ x0, z0, x1, z1, h }].
 */
export function boitesPourCellule(boites, cel, max = 6) {
  const compte = boites.map(() => 0), un = [null];
  for (const az of [236, 247.5, 262]) for (const el of [1.5, 6, 12, 20]) {
    const r = el * Math.PI / 180, a = az * Math.PI / 180, dx = Math.cos(r) * Math.sin(a), dy = Math.sin(r), dz = -Math.cos(r) * Math.cos(a);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (const y of [0.1, 1, 3, 6, 9.5]) {
      const x = cel.x0 + (cel.x1 - cel.x0) * (i + 0.5) / 3, z = cel.z0 + (cel.z1 - cel.z0) * (j + 0.5) / 3;
      for (let k = 0; k < boites.length; k++) { un[0] = boites[k]; if (ombreDuSoleil(un, x, y, z, dx, dy, dz, 0.05) < 0.5) compte[k]++; }
    }
  }
  return boites.map((b, k) => ({ b, n: compte[k] })).filter(q => q.n > 0).sort((u, v) => v.n - u.n).slice(0, max).map(q => q.b);
}

/**
 * The light of the sky of the visit, as numbers the drawing hands to the shaders and the lamps (rendu.ciel(etat) of rendu-lieu.js): one object made once, rewritten
 * in place (no allocation), and pure (no GL, no clock: the caller gives it the time that passed). `appliquer(etat)` reads the clock's state
 * { phase, poids [jour, bleu, lampes], soleil { dir, intensite }, zenith, horizon, etoiles, pluie, lampes }; `avancer(dt)` moves the lamps' ramp toward `etat.lampes`.
 * What it holds: zenith, horizon, etoiles, nebuleuse (the sky seen), soleilDir, soleilCol (the sun's light on a surface that faces it), puits, fenetre (the sky as light
 * colours), ambiance (the open air), corniche, expo, jour, bleu, nuit, pluie, and soir[1..5] (the evening lamps' brightness, 0..1).
 */
export function creerLumiereDuCiel() {
  const C = {
    zenith: new Float64Array([0.015, 0.04, 0.13]), horizon: new Float64Array([0.28, 0.22, 0.26]), etoiles: 1, nebuleuse: 0.2,
    soleilDir: new Float64Array([0, 1, 0]), soleilCol: new Float64Array(3), soleil: 0, haut: 0,
    puits: new Float64Array(3), toit: new Float64Array(3), fenetre: new Float64Array(3), ambiance: new Float64Array(3), corniche: new Float64Array(3),
    expo: 1, jour: 0, bleu: 0, nuit: 1, pluie: 0, progres: RAMPE_SOIR_S, cible: RAMPE_SOIR_S, appels: 0,
    soir: new Float64Array([1, 1, 1, 1, 1, 1]),            // index 0 is the group of what has no hour (always 1)
  };
  const R = REGLAGE_CIEL;
  const fini = v => typeof v === "number" && Number.isFinite(v);
  const k01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  let premier = true;
  C.appliquer = function appliquer(etat) {
    if (!etat || typeof etat !== "object") return false;
    C.appels++;
    const po = etat.poids, p0 = po && fini(po[0]) ? k01(po[0]) : 0, p1 = po && fini(po[1]) ? k01(po[1]) : 0, p2 = po && fini(po[2]) ? k01(po[2]) : 1;
    const pluie = fini(etat.pluie) ? k01(etat.pluie) : 0, P = R.pluie;
    C.jour = p0; C.bleu = p1; C.nuit = p2; C.pluie = pluie;
    // the sky seen: greyer and a little darker in the rain, the stars and the nebula hidden by the cloud
    const zn = etat.zenith, hz = etat.horizon, gris = P.gris * pluie;
    const zl = zn && fini(zn[0]) ? 0.3 * zn[0] + 0.5 * zn[1] + 0.2 * zn[2] : 0, hl = hz && fini(hz[0]) ? 0.3 * hz[0] + 0.5 * hz[1] + 0.2 * hz[2] : 0;
    for (let i = 0; i < 3; i++) {
      const z = zn && fini(zn[i]) ? Math.max(0, zn[i]) : C.zenith[i], h = hz && fini(hz[i]) ? Math.max(0, hz[i]) : C.horizon[i];
      C.zenith[i] = (z * (1 - gris) + zl * gris) * (1 - 0.2 * pluie);
      C.horizon[i] = (h * (1 - gris) + hl * gris) * (1 - 0.1 * pluie);
    }
    const et = fini(etat.etoiles) ? k01(etat.etoiles) : 0;
    C.etoiles = et * (1 - 0.92 * pluie); C.nebuleuse = 0.2 * et * (1 - 0.85 * pluie);
    // the sun
    const so = etat.soleil || {}, dir = so.dir;
    let dx = dir && fini(dir[0]) ? dir[0] : 0, dy = dir && fini(dir[1]) ? dir[1] : 1, dz = dir && fini(dir[2]) ? dir[2] : 0;
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    C.soleilDir[0] = dx; C.soleilDir[1] = dy; C.soleilDir[2] = dz;
    const inten = (fini(so.intensite) ? Math.max(0, so.intensite) : 0) * (dy > 0 ? 1 : 0) * (1 - (1 - P.soleil) * pluie);
    C.soleil = inten; C.haut = k01(dy / 0.5);
    C.soleilCol[0] = R.soleil * inten; C.soleilCol[1] = R.soleil * inten * (0.44 + 0.42 * C.haut); C.soleilCol[2] = R.soleil * inten * (0.08 + 0.55 * C.haut);
    // the sky as light: through the oculus and the skylights, through the windows, in the open air, in the cove of the rooms that look at it
    const pc = 1 - (1 - P.ciel) * pluie, pf = 1 - (1 - P.fenetre) * pluie;
    for (let i = 0; i < 3; i++) {
      C.puits[i] = (p0 * R.puits.jour[i] + p1 * R.puits.bleu[i] + p2 * R.puits.nuit[i]) * pc;
      C.toit[i] = R.toit.facteur * (p0 * R.toit.jour[i] + p1 * R.puits.bleu[i] + p2 * R.toit.nuit[i]) * pc;
      // by day the plaster of the hall is warm (360: the light of the windows is not the colour the sky is drawn in); as the day goes (`p0` 1 to 0 by 17:50) the sky it looks at carries the colour
      C.fenetre[i] = ((1 - p0) * (R.fenetre.horizon * C.horizon[i] + R.fenetre.zenith * C.zenith[i] + p2 * R.fenetre.lune[i]) + p0 * R.fenetre.chaleur[i]) * pf;
      C.ambiance[i] = R.ambiance.ciel * (0.65 * C.zenith[i] + 0.35 * C.horizon[i]) + p1 * R.ambiance.bleu[i] * (1 - 0.5 * pluie) + (0.3 + 0.7 * p2) * R.ambiance.lune[i];
      C.corniche[i] = R.corniche * C.horizon[i];
    }
    C.expo = p0 * R.exposition.jour + p1 * R.exposition.bleu + p2 * R.exposition.lampes;
    const l = fini(etat.lampes) ? k01(etat.lampes) : 0;
    C.cible = l * RAMPE_SOIR_S;
    if (premier) { C.progres = C.cible; premier = false; C.facteursSoir(); }
    return true;
  };
  /** Seconds that passed since the last call: the evening lamps' ramp moves toward its target, at one second a second, either way. */
  C.avancer = function avancer(dt) {
    if (!(dt > 0) || C.progres === C.cible) return false;
    const d = C.cible - C.progres, pas = Math.min(Math.abs(d), dt);
    C.progres += d > 0 ? pas : -pas;
    C.facteursSoir();
    return true;
  };
  /** The brightness of each group of evening lamps, from the ramp (a smooth start and a smooth stop, group by group). */
  C.facteursSoir = function facteursSoir() {
    C.soir[0] = 1;
    for (let g = 1; g <= 5; g++) C.soir[g] = lisse(0, FONDU_SOIR_S, C.progres - DELAI_SOIR_S[g]);
  };
  C.facteursSoir();
  // Before the clock's first word the place is at night with the lamps lit (the blue hour's night, as ETAT_CIEL has always said): the same state, so that no light is missing in the
  // first frames. The first real call then lands where the clock says (premier), it does not ramp from here.
  C.appliquer({ poids: [0, 0, 1], zenith: ETAT_CIEL.zenith, horizon: ETAT_CIEL.horizon, etoiles: ETAT_CIEL.etoiles, soleil: { dir: [0, 1, 0], intensite: 0 }, pluie: 0, lampes: 1 });
  premier = true; C.appels = 0;
  return C;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const moy = (liste, f) => liste.length ? liste.reduce((n, l) => n + f(l), 0) / liste.length : 0;
const IMPORTANCE = { oeuvre: 9, decor: 8, objet: 7, verriere: 6, fenetre: 5, fuite: 3, remplissage: 2 };
const clamp01 = v => Math.min(1, Math.max(0, v));
const clampM = (v, a, b) => Math.min(b, Math.max(a, v));
const toucheCellule = (l, c, marge) => Math.hypot(Math.max(c.x0 - marge - l.p[0], 0, l.p[0] - c.x1 - marge), Math.max(c.z0 - marge - l.p[2], 0, l.p[2] - c.z1 - marge)) < l.portee;

/**
 * The lamps of a plan: [{ id, salle, type, p, dir, dedans, bord, I, portee, couleur (linear [r, g, b]), appareil, tige, etat, origine, importance, cellules }]
 * from the decor (a lamp each), the windows and skylights (the sky's light), the works (a spot a showcase, a bar a panel), the doors
 * (what a lit room spills), the windows of lit rooms (what falls on the gravel) and, where a room would be dark, a ceiling light.
 * `lampesObjets` are the lamps the objects bring (lieu-objets.js). The result has `parCellule`: Map(cell id -> its lamps, the strongest, at most `max`).
 */
export function lampesDePlan(lieu, lampesObjets = [], etat = ETAT_CIEL, opt = {}) {
  const palier = opt.palier === 1 ? 1 : 2, max = palier === 2 ? 11 : 7;
  const out = [];
  const add = l => {
    l.etat = l.etat || "toujours"; l.importance = l.importance ?? IMPORTANCE[l.origine] ?? 1; l.appareil = l.appareil ?? null;
    if (l.origine === "decor") l.I *= FORCE_DECOR[l.salle] ?? 1;
    if (l.couleur === ROUGE_INACTINIQUE) delete l.soir;           // the red of the darkroom has no hour (C1, D170 (d) 390)
    if (etat.allume.includes(l.etat)) out.push(l);
    return l;
  };
  const spot = (o, p, dir, [dedans, bord], I, portee, couleur) => add({ type: "spot", p, dir: norm(dir), dedans, bord, I, portee, couleur, ...o });
  const point = (o, p, I, portee, couleur) => add({ type: "point", p, I, portee, couleur, ...o });
  const salle = id => lieu.par.get(id);
  const hor = etat.lumiere || etat.horizon;   // the light the sky lets in (not the colour it is drawn in)
  const milieu = s => [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];
  const distMur = (s, x, z) => Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);

  // ---- 1. the decor: a lamp each
  const meubles = Object.values(BAT.MEUBLES || {});
  const portesDe = id => BAT.GRAPHE.portes.filter(p => p.de === id || p.vers === id);
  (BAT.DECOR || []).forEach((d, k) => {
    if (!/^lampe|^lampadaire$|^suspension$/.test(d.type) || d.allume === false) return;
    const s = salle(d.salle); if (!s) return;
    const h = Number.isFinite(d.h) ? d.h : 1.5, [cx, cz] = milieu(s), id = d.id || `decor-${k}`, etatL = d.allume && d.allume !== true ? d.allume : "couchant";
    const o = { id, salle: s.id, origine: "decor", etat: etatL };
    if (SOIR_SALLES[s.id] && d.type !== "lampe-a-bras") o.soir = SOIR_SALLES[s.id];       // an evening lamp: it clicks on with the hall's and the gallery's (ciel(etat), C1)
    const chaud = BLANCS.chaud, y = Number.isFinite(d.y) ? d.y + h : null;     // `y` is the foot of an object that does not stand on the floor: its light is at its top
    const sur = meubles.find(r => d.x >= r[0] - 0.05 && d.x <= r[2] + 0.05 && d.z >= r[1] - 0.05 && d.z <= r[3] + 0.05);
    const pupitre = (BAT.OEUVRES || []).find(w => w.type === "pupitre" && w.salle === s.id && Math.hypot(w.x - d.x, w.z - d.z) < 0.6);
    const pres = distMur(s, d.x, d.z);
    // the way it faces: `cap` (an angle of the plan: 0 looks north), else the middle of the room
    let vers;
    if (Number.isFinite(d.cap)) vers = [-Math.sin(d.cap), -Math.cos(d.cap)];
    else { const l = Math.hypot(cx - d.x, cz - d.z) || 1; vers = [(cx - d.x) / l, (cz - d.z) / l]; }
    if (d.type === "suspension" || d.suspendue) {           // hung from the ceiling by a cord: the plan's `h` is the height of the lamp
      const k = Math.max(1, (h / 2.4) ** 2);
      spot({ ...o, appareil: "suspension", tige: true }, [d.x, y ?? h, d.z], [0, -1, 0], [34, 70], d.type === "suspension" ? 9 * k : 6, d.type === "suspension" ? h + 3.5 : 5, chaud);
    } else if (d.type === "lampadaire") point({ ...o, appareil: "lampadaire" }, [d.x, y ?? Math.max(h, 1.2), d.z], 6, 9, chaud);
    else if (d.type === "lampe-a-bras") {
      // the head of the lamp, 0.7 m from its pole toward the model on the table, its light aimed at the model (the hand on the lamp turns both about the pole: `polo`)
      const MQ = BAT.MAQUETTE, cible = MQ && Number.isFinite(MQ.cx) ? [MQ.cx, MQ.y ?? 0.9, MQ.cz] : [d.x + vers[0], 0.9, d.z + vers[1]];
      const l2 = Math.hypot(cible[0] - d.x, cible[2] - d.z) || 1, ux = (cible[0] - d.x) / l2, uz = (cible[2] - d.z) / l2, tete = [d.x + ux * 0.7, (y ?? h) - 0.14, d.z + uz * 0.7];
      spot({ ...o, appareil: "bras", polo: [d.x, d.z] }, tete, [cible[0] - tete[0], cible[1] - tete[1], cible[2] - tete[2]], [22, 50], 7, 4.5, chaud);
    }
    else if (s.ambiance === "rouge") spot({ ...o, appareil: "inactinique" }, [d.x, y ?? h, d.z], [vers[0], -0.55, vers[1]], [40, 80], LAMPE_ROUGE, 9, ROUGE_INACTINIQUE);
    else if (pupitre) spot({ ...o, appareil: "suspension", tige: true }, [d.x, 1.9, d.z], [0, -1, 0], [24, 56], 2.6, 4, chaud);
    else if (pres <= 0.35 && h >= 1) spot({ ...o, appareil: "applique" }, [d.x, y ?? h, d.z], [vers[0] * 0.3, -1, vers[1] * 0.3], [30, 75], 8, 5, chaud);
    else if (h >= s.H - 0.8 && h >= 1) spot({ ...o, appareil: "suspension", tige: true }, [d.x, y ?? h, d.z], [0, -1, 0], [34, 70], 9, 6, chaud);
    else if (sur) point({ ...o, appareil: "table" }, [d.x, y ?? (h >= 1 ? h : 0.8 + h), d.z], 1.2, 2.5, chaud);
    else {
      // a small lamp next to a door: the lit sign over it (the darkroom's red one, over its door in the gallery)
      const porte = portesDe(s.id).map(p => ({ p, d: Math.hypot(p.mx - d.x, p.mz - d.z) })).sort((u, v) => u.d - v.d)[0];
      const autre = porte && salle(porte.p.de === s.id ? porte.p.vers : porte.p.de);
      if (h < 1 && porte && porte.d < 3) point({ ...o, appareil: "applique" }, [d.x, y ?? porte.p.haut + 0.15, d.z], 2.5, 3.5, autre && autre.ambiance === "rouge" ? ROUGE_INACTINIQUE : chaud);
      else point({ ...o, appareil: "table" }, [d.x, y ?? Math.max(h, 0.4), d.z], 1.2, 2.5, chaud);
    }
  });

  // ---- 2. the windows (the sky's light inward) and the skylights
  for (const ov of lieu.ouvertures) {
    const s = salle(ov.salle);
    if (s.dehors) continue;
    if (ov.type === "fenetre") {
      const larg = ov.b - ov.a, haut = ov.y1 - ov.y0, A = larg * haut, n = Math.min(3, Math.ceil(larg / 3.2 - 1e-9));
      const prof = Math.abs(ov.nx) > 0.5 ? s.x1 - s.x0 : s.z1 - s.z0;
      const poids = ov.genre === "claustra" || ov.genre === "fente" ? 0.4 : 1;
      const y = Math.min(ov.y0 + haut / 2, 0.6 * s.H), I = 0.9 * Math.pow(A, 0.8) * poids / n;
      for (let i = 0; i < n; i++) {
        const u = ov.a + larg * (i + 0.5) / n, x = ov.axe === "h" ? u : ov.c - ov.nx * 0.35, z = ov.axe === "h" ? ov.c - ov.nz * 0.35 : u;
        spot({ id: `${ov.id}-${i}`, salle: s.id, origine: "fenetre", etat: "toujours", ciel: "fenetre" }, [x, y, z], [-ov.nx, -0.12, -ov.nz], [55, 88], I, clampM(1.3 * prof, 6, 18), hor);
      }
    } else if (ov.type === "verriere") {
      if (ov.genre === "oculus") {
        const r = (ov.x1 - ov.x0) / 2;
        spot({ id: ov.id, salle: s.id, origine: "verriere", appareil: "puits", faisceau: true, rayon: r, ciel: "puits" }, [(ov.x0 + ov.x1) / 2, s.H + 0.6, (ov.z0 + ov.z1) / 2], [0, -1, 0], [14, 40], 7.8 * r * r, 14, BLANCS.froid);
      } else spot({ id: ov.id, salle: s.id, origine: "verriere", faisceau: true, rayon: Math.min(ov.x1 - ov.x0, ov.z1 - ov.z0) / 2, ciel: "toit" }, [(ov.x0 + ov.x1) / 2, s.H - 0.2, (ov.z0 + ov.z1) / 2], [0, -1, 0], [50, 85], 1.1 * Math.pow(ov.aire, 0.8), 1.2 * s.H + 2, hor);
    }
  }
  // ---- 2b. the low sun through the windows and the skylights that can see it (opt.soleil; the drawing moves their direction and strength with the clock).
  // One spot each, aimed along the sun's rays: its patch of light falls on the walls and the floor beyond. A window that faces away from the sun, or that the
  // buildings hide from it at the start of the evening (12 degrees), is left out: it would take a place in a cell for nothing.
  if (opt.soleil) {
    const D0 = REGLAGE_CIEL.soleilDepart.dir, boites = boitesDuBati(lieu), horiz = Math.hypot(D0[0], D0[2]), sh = [D0[0] / horiz, D0[2] / horiz];
    const voit = (x, y, z) => ombreDuSoleil(boites, x, y, z, D0[0], D0[1], D0[2], 0.1) > 0.5;
    const rayon = [-D0[0], -D0[1], -D0[2]];
    const vol = (s, p, d) => {                                 // how far a shaft flies in its room: to the first wall or the floor, at most 40 m
      const tx = d[0] > 1e-6 ? (s.x1 - p[0]) / d[0] : d[0] < -1e-6 ? (s.x0 - p[0]) / d[0] : Infinity, tz = d[2] > 1e-6 ? (s.z1 - p[2]) / d[2] : d[2] < -1e-6 ? (s.z0 - p[2]) / d[2] : Infinity;
      return clampM(Math.min(tx, tz, d[1] < -1e-6 ? -p[1] / d[1] : Infinity), 2, 40);
    };
    const forceRai = (s, p, poids) => REGLAGE_CIEL.rai * (vol(s, p, rayon) ** 2 + 0.3) / 8 * poids;
    const cone = A => { const r = Math.sqrt(A / Math.PI), d = clampM(Math.atan(1.5 * r / 13) / DEG, 6, 19); return [d * 0.85, d * 1.35 + 2]; };    // a shaft keeps about the size of its opening, 13 m on, a little more (its edge is soft)
    for (const ov of lieu.ouvertures) {
      const s = salle(ov.salle);
      if (s.dehors) continue;
      if (ov.type === "fenetre") {
        if (ov.nx * sh[0] + ov.nz * sh[1] < 0.15) continue;
        const larg = ov.b - ov.a, haut = ov.y1 - ov.y0, A = larg * haut, u = (ov.a + ov.b) / 2, poids = ov.genre === "claustra" || ov.genre === "fente" ? 0.4 : 1;
        const y = ov.y0 + haut / 2, x = ov.axe === "h" ? u : ov.c - ov.nx * 0.35, z = ov.axe === "h" ? ov.c - ov.nz * 0.35 : u, dehorsPt = [x + ov.nx * 0.85, y, z + ov.nz * 0.85];
        if (!voit(...dehorsPt)) continue;
        spot({ id: `${ov.id}-soleil`, salle: s.id, origine: "soleil", etat: "soleil", importance: 5.5, ouverture: ov.id, sortie: dehorsPt, aire: A * poids }, [x, y, z], rayon, cone(A * poids), forceRai(s, [x, y, z], poids), 40, [1, 0.72, 0.42]);
      } else if (ov.type === "verriere") {
        const cx = (ov.x0 + ov.x1) / 2, cz = (ov.z0 + ov.z1) / 2, A = ov.genre === "oculus" ? ov.aire * 0.785 : ov.aire, y = s.H + 0.5;
        if (!voit(cx, y, cz)) continue;
        spot({ id: `${ov.id}-soleil`, salle: s.id, origine: "soleil", etat: "soleil", importance: 5.5, ouverture: ov.id, sortie: [cx, y + 0.5, cz], aire: A }, [cx, y, cz], rayon, cone(A), forceRai(s, [cx, y, cz], 1), 40, [1, 0.72, 0.42]);
      }
    }
  }
  const couleurDe = id => {
    const l = out.filter(q => q.salle === id && q.origine === "decor");
    return l.length ? [0, 1, 2].map(i => moy(l, q => q.couleur[i])) : null;
  };
  for (const ov of lieu.ouvertures) {                                               // the windows of lit rooms fall on the court (and the garden)
    if (ov.type !== "fenetre" || !ov.vers) continue;
    const s = salle(ov.salle), dehors = salle(ov.vers), c = couleurDe(s.id);
    if (!dehors || !dehors.dehors || !c || s.dehors) continue;
    const A = (ov.b - ov.a) * (ov.y1 - ov.y0), u = (ov.a + ov.b) / 2, y = Math.min(ov.y0 + (ov.y1 - ov.y0) / 2, 2.2);
    const x = ov.axe === "h" ? u : ov.c + ov.nx * (ov.e / 2 + 0.4), z = ov.axe === "h" ? ov.c + ov.nz * (ov.e / 2 + 0.4) : u;
    spot({ id: `${ov.id}-dehors`, salle: dehors.id, origine: "fenetre", deSalle: s.id }, [x, y, z], [ov.nx * 0.94, -0.34, ov.nz * 0.94], [30, 75], 0.5 * Math.pow(A, 0.8), 9, c);
  }

  // ---- 3. the works: a spot a showcase, a bar a panel
  for (const w of BAT.OEUVRES || []) {
    const s = salle(w.salle); if (!s) continue;
    if (w.type === "vitrine") {
      const [fx, fz] = w.face || milieu(s), p = [w.x + (fx - w.x) * 0.36, Math.min(s.H - 0.2, 4), w.z + (fz - w.z) * 0.36];
      spot({ id: `vitrine-${w.id}`, salle: s.id, origine: "oeuvre", appareil: "rail", tige: s.H > 4.5 }, p, [w.x - p[0], 1.45 - p[1], w.z - p[2]], [8, 17], 52, 10, BLANCS.neutre);
    } else if (w.type === "panneau") {
      const top = Math.min(3.15, s.H - 0.62), p = [w.x + w.nx * 0.16, top + 0.09, w.z + w.nz * 0.16];
      spot({ id: `panneau-${w.id}`, salle: s.id, origine: "oeuvre", appareil: null }, p, [-w.nx * 0.2, -1, -w.nz * 0.2], [40, 80], 3 + 0.35 * w.l, 4.5, BLANCS.neutre);
    }
  }

  // ---- 4. what the objects bring (the screen of a tube, the strips of a shelf)
  for (const l of lampesObjets) add({ origine: "objet", ...l });

  // ---- 5. the lit rooms spill through their doors (the clarity of a room: its lamps' strength over its volume)
  const clarte = id => { const s = salle(id), l = out.filter(q => q.salle === id && q.origine !== "fuite" && q.origine !== "remplissage"); return clamp01(l.reduce((n, q) => n + q.I * q.portee * q.portee, 0) / Math.max(1, s.aire * s.H) / 2); };
  const claires = new Map(lieu.salles.map(s => [s.id, clarte(s.id)]));
  const teinteSalle = id => {
    const l = out.filter(q => q.salle === id && q.origine !== "fuite"), w = l.reduce((n, q) => n + q.I, 0) || 1;
    return [0, 1, 2].map(i => l.reduce((n, q) => n + q.couleur[i] * q.I, 0) / w);
  };
  for (const p of BAT.GRAPHE.portes) {
    for (const [ici, autre, sg] of [[p.de, p.vers, 1], [p.vers, p.de, -1]]) {
      const S = salle(ici), T = salle(autre), cl = claires.get(autre);
      if (S.dehors || T.dehors || cl < 0.15) continue;
      // a darkroom spills red; it also receives red: its door has a light trap, and the gallery's white lamps, lit by the evening, would wash its tiles pale (B3a, D170 (d) 404)
      const rouge = T.ambiance === "rouge" || S.ambiance === "rouge", aire = (p.b - p.a) * p.haut;
      const x = p.mx + p.nx * sg * 0.4, z = p.mz + p.nz * sg * 0.4;                // 0.4 m inside the room `ici`
      point({ id: `fuite-${p.id}-${ici}`, salle: ici, origine: "fuite", deSalle: autre }, [x, Math.min(1.7, 0.7 * p.haut), z], Math.min(4, 1.2 * cl * Math.pow(aire, 0.7)) * (rouge ? 0.3 : 1), clampM(3 * (p.b - p.a), 3, 7), rouge ? ROUGE_INACTINIQUE : teinteSalle(autre));
    }
  }

  // ---- 6. a room with nothing near its middle gets a soft ceiling light
  for (const s of lieu.salles) {
    if (s.dehors) continue;
    const [cx, cz] = milieu(s), e = eclairementEn(out, s.id, cx, 1.6, cz);
    if (Math.max(...e) < 0.05) {
      const rouge = s.ambiance === "rouge";
      spot({ id: `remplissage-${s.id}`, salle: s.id, origine: "remplissage", appareil: "encastre" }, [cx, s.H - 0.05, cz], [0, -1, 0], [30, 80], 2, clampM(Math.sqrt(s.aire), 5, 9), rouge ? ROUGE_INACTINIQUE : BLANCS.chaud);
    }
  }

  // ---- 7. per cell: the strongest (the most at any of nine points and four mid-edges, not the mean), among those whose reach touches the cell widened by 2 m
  const parCellule = new Map();
  for (const l of out) l.cellules = [];
  const lum = e => (e[0] + e[1] + e[2]) / 3;
  const bords = [];
  for (const sl of lieu.salles) for (let i = 0; i < sl.cellules.length; i++) for (let j = i + 1; j < sl.cellules.length; j++) {
    const A = sl.cellules[i], B = sl.cellules[j], pts = [];
    const zo = [Math.max(A.z0, B.z0), Math.min(A.z1, B.z1)], xo = [Math.max(A.x0, B.x0), Math.min(A.x1, B.x1)];
    const sur = (u0, u1, f) => { for (let k = 0; k < 7; k++) pts.push(f(u0 + (u1 - u0) * (k + 0.5) / 7)); };
    if ((Math.abs(A.x1 - B.x0) < 1e-6 || Math.abs(B.x1 - A.x0) < 1e-6) && zo[1] > zo[0] + 0.1) { const x = Math.abs(A.x1 - B.x0) < 1e-6 ? A.x1 : A.x0; sur(zo[0], zo[1], z => [x, z]); }
    else if ((Math.abs(A.z1 - B.z0) < 1e-6 || Math.abs(B.z1 - A.z0) < 1e-6) && xo[1] > xo[0] + 0.1) { const z = Math.abs(A.z1 - B.z0) < 1e-6 ? A.z1 : A.z0; sur(xo[0], xo[1], x => [x, z]); }
    if (pts.length) bords.push([A, B, pts]);
  }
  const bordsDe = new Map(lieu.cellules.map(c => [c.id, []]));
  for (const [A, B, pts] of bords) { bordsDe.get(A.id).push(pts); bordsDe.get(B.id).push(pts); }
  const score = new Map();                                              // cell id -> Map(lamp -> its best illumination on the cell)
  for (const cel of lieu.cellules) {
    const pts = [];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) pts.push([cel.x0 + (cel.x1 - cel.x0) * (a + 0.5) / 3, cel.z0 + (cel.z1 - cel.z0) * (b + 0.5) / 3]);
    const mx = (cel.x0 + cel.x1) / 2, mz = (cel.z0 + cel.z1) / 2;
    pts.push([cel.x0, mz], [cel.x1, mz], [mx, cel.z0], [mx, cel.z1]);
    for (const b of bordsDe.get(cel.id)) pts.push(...b);
    const note = l => pts.reduce((n, [x, z]) => Math.max(n, lum(eclairementDe(l, x, 1.0, z))), 0);
    const triees = out.filter(l => l.salle === cel.salle && toucheCellule(l, cel, 2)).map(l => ({ l, e: note(l) })).sort((u, v) => v.e - u.e || v.l.importance - u.l.importance);
    score.set(cel.id, new Map(triees.map(x => [x.l, x.e])));
    parCellule.set(cel.id, triees.slice(0, max).map(x => x.l));
  }
  // The sun's patches fall high on a wall, where a lamp's light at the height of the eye does not see them: the cells a shaft crosses (its cone, followed from the opening to
  // 36 m, above the floor) keep its lamp, in the place of the weakest of their lamps.
  if (opt.soleil) {
    for (const l of out) {
      if (l.origine !== "soleil") continue;
      const s = salle(l.salle), tb = Math.tan(l.bord * DEG);
      for (const cel of s.cellules) {
        let touche = false;
        for (let t = 0.5; t < 36 && !touche; t += 0.75) {
          const y = l.p[1] + l.dir[1] * t;
          if (y < -0.5) break;
          const x = l.p[0] + l.dir[0] * t, z = l.p[2] + l.dir[2] * t, d = Math.hypot(Math.max(cel.x0 - x, 0, x - cel.x1), Math.max(cel.z0 - z, 0, z - cel.z1));
          if (d < t * tb * 0.8) touche = true;
        }
        if (!touche) continue;
        const liste = parCellule.get(cel.id);
        if (liste.includes(l)) continue;
        if (liste.length >= max) {
          let faible = -1, fe = Infinity;
          liste.forEach((q, k) => { const e = q.origine === "soleil" ? Infinity : score.get(cel.id).get(q) ?? 0; if (e < fe) { fe = e; faible = k; } });
          if (faible < 0) continue;
          liste.splice(faible, 1);
        }
        liste.push(l);
      }
    }
  }
  const tenue = (l, cel) => { if (l.origine === "soleil") return Infinity; let n = score.get(cel.id).get(l) ?? 0; for (const pts of bordsDe.get(cel.id)) for (const [x, z] of pts) n = Math.max(n, lum(eclairementDe(l, x, 1.0, z))); return n; };
  // The same point must get the same light from either side of a border inside a room: a lamp a neighbour keeps, and that still counts for more than
  // 5 % of the light on the shared border, is added here (the weakest leaves if the list is full). Three passes settle it.
  for (let passe = 0; passe < 8; passe++) {
    let change = false;
    for (const [A, B, pts] of bords) for (const [X, Y] of [[A, B], [B, A]]) {
      const lx = parCellule.get(X.id), ly = parCellule.get(Y.id);
      const total = pts.map(([x, z]) => { const u = new Set([...lx, ...ly]); let n = 0; for (const l of u) n += lum(eclairementDe(l, x, 1.0, z)); return n; });
      const manque = ly.filter(l => !lx.includes(l)).map(l => ({ l, e: Math.max(...pts.map(([x, z], k) => lum(eclairementDe(l, x, 1.0, z)) / Math.max(total[k], 1e-6))) })).filter(m => m.e > 0.05).sort((u, v) => v.e - u.e);
      for (const m of manque) {
        if (lx.length >= max) {
          let faible = -1, fe = Infinity;
          lx.forEach((l, k) => { const e = tenue(l, X); if (e < fe && !ly.includes(l)) { fe = e; faible = k; } });
          if (faible < 0) break;
          lx.splice(faible, 1);
        }
        lx.push(m.l); change = true;
      }
    }
    if (!change) break;
  }
  for (const [id, liste] of parCellule) for (const l of liste) l.cellules.push(id);
  out.parCellule = parCellule;
  out.max = max;
  return out;
}

/** The illumination of one lamp at a point, as the drawing's shader gives it for a surface facing the lamp (the table's unit): [r, g, b]. */
export function eclairementDe(l, x, y, z) {
  const dx = x - l.p[0], dy = y - l.p[1], dz = z - l.p[2], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
  if (d >= l.portee) return [0, 0, 0];
  let a = l.I / (d2 + 0.3) * (1 - (d / l.portee) ** 4) ** 2;
  if (l.type === "spot") a *= smooth(Math.cos(l.bord * DEG), Math.cos(l.dedans * DEG), (dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / (d || 1));
  const c = Array.isArray(l.couleur) ? l.couleur : [1, 1, 1];
  return [c[0] * a, c[1] * a, c[2] * a];
}
/** The illumination of a room at a point (its own lamps only): [r, g, b], in the table's unit (the drawing multiplies by its power). */
export function eclairementEn(lampes, salle, x, y, z) {
  const t = [0, 0, 0];
  for (const l of lampes) if (l.salle === salle) { const e = eclairementDe(l, x, y, z); t[0] += e[0]; t[1] += e[1]; t[2] += e[2]; }
  return t;
}
