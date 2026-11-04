// The museum's acoustic table: what each room sounds like, the weights that glide from one room to the next through a
// door, the floor under the foot, and where the sounds come from. Data and small calculations only: no DOM, no Web Audio,
// no clock, no Math.random, so Node can run it and the bench can measure it. The placement (emetteurs.js, murs.js) reads it;
// the network of delays (reseau.js) and the assembly of the spatial layer (espace.js) do; none of them changes a number here except through this file.
// EVERY NUMBER BELOW IS A STARTING VALUE: this is the table to adjust by ear (the bench's R1, R6, E3 and D2 measure it).
import { SALLES, OEUVRES, DECOR, GRAPHE, ENTREE, MURS, MURS_HAUT, EPAISSEUR, PLAN_D_AUJOURDHUI, DERIVE, salleEn } from "./batiment.js?v=20261103-r1";
import { HAUTEURS as HAUTEURS_PLAN, VOLUMES as VOLUMES_PLAN } from "./lieu.js?v=20261103-r1";
import { RECETTES, niveauPas } from "./pas.js?v=20261103-r1";
import { bacsDe, reperePc } from "./poses.js?v=20261103-r1";

export { MURS, MURS_HAUT, EPAISSEUR };   // re-exported for the neighbours that need the walls with the table

// ---------- Switches (the buttons of the ear tests) ----------
export const NIVEAU_PAS_DBFS = -33;      // an OUTPUT level, not a voice gain: the peak of a walking step on stone at the output (after the bus, the master, the compressor and the limiter), in the louder channel; niveauPas() adds the speed and the floor
// Between the voice and the output sit: the bus (0.72, sound.js), the master (0.68, sound.js), the foot's pan (+-0.15, an equal-power
// StereoPanner, whose louder channel keeps cos((1 - 0.15) * pi / 4) = 0.786, that is -2.1 dB), then the compressor (threshold -15,
// knee 10, ratio 6) and the limiter (threshold -4, ratio 20) of sound.js. The first three ATTENUATE by 8.3 dB. The last two do not
// touch a quiet step (it sits far under both thresholds) but both carry the automatic make-up gain of the Web Audio compressor
// (the spec's and Blink's (1 / saturate(1, k))^0.6), which RAISES everything that passes. So: COMPENSATION_CHAINE_DB = 8.3 - make-up.
export const PAN_PIED = 0.15;
export const ATTENUATION_CHAINE_DB = 20 * Math.log10(1 / (0.72 * 0.68)) - 20 * Math.log10(Math.cos((1 - PAN_PIED) * Math.PI / 4));   // +8.3 dB: what the bus, the master and the pan take away
// MEASURED: 7.6 dB. The bench's banc/e0b.mjs (a sine at -33 dBFS at the bus input, output over input, through the real chain of
// sound.js, offline, Edge headless on the RTX 4050, 27 October 2026) gives 7.61 dB, flat from -60 to -10 dBFS (7.60 to 7.62), left = right.
// It was provisional at 7.5 (the Blink formula, about +7.3 to +7.6). The day the chain changes (bus, master, compressor, limiter), E0b is
// replayed and this number is the only one to change, and NIVEAU_VOIX_PAS_DB with it.
export const RATTRAPAGE_COMPRESSEURS_DB = 7.6;
export const COMPENSATION_CHAINE_DB = ATTENUATION_CHAINE_DB - RATTRAPAGE_COMPRESSEURS_DB;     // about +0.8 dB: what a voice gain must ADD to NIVEAU_PAS_DBFS
export const NIVEAU_VOIX_PAS_DB = NIVEAU_PAS_DBFS + COMPENSATION_CHAINE_DB;     // about -32.3 dB (gain 0.0243 for a tampon of peak 1), before niveauPas(): the make-up is measured (E0b), the level of a step is still to be judged by ear
export const ECART_PAS_DB = 1.5;         // the draw of each step: +-1.5 dB around its level (SPEC-son-musee.md, 4.6, "Niveau")
/**
 * The draw of one step in dB, between -ECART_PAS_DB and +ECART_PAS_DB, from the INJECTED random source `hasard` (a function
 * returning [0, 1), such as the seeded generator of the caller; never Math.random here). The caller gives it to gainVoixPas as `ecartDb`, which adds it in dB.
 */
export const ecartPasDb = hasard => (hasard() * 2 - 1) * ECART_PAS_DB;
/**
 * Linear gain of the voice of one step (a tampon of peak 1): NIVEAU_VOIX_PAS_DB + niveauPas(r, sol) + ecartDb, the floor
 * included. `r` is NOT null: it is the result of suivre() (the step the caller got), the caller tests that before. `ecartDb`
 * (default 0) is the draw of ecartPasDb(hasard). E1 in the real chain is the judge.
 */
export const gainVoixPas = (r, sol, ecartDb = 0) => Math.pow(10, (NIVEAU_VOIX_PAS_DB + niveauPas(r, sol) + ecartDb) / 20);
export const HRTF_ACTIF = true;          // true: the two emitters use a HRTF panner at state 3; false: a plain stereo pan
export const SOLS_VARIES = true;         // true: one floor per room (five heard floors); false: stone everywhere but the rug
// The picture shows a single dark polished floor. The coordination kept the five heard floors of the sound brief anyway,
// to be judged by ear; with SOLS_VARIES false, solEn gives stone everywhere except the one material the picture does show:
// the rug of Game Development.

// The rug of Game Development, [x0, z0, x1, z1]. A COPY of the rectangle the drawing traces (rendu.js, the line
// rectLines(lines, 14.4, 1.6, 16.9, 4.6, ...)); the bench's M6 reads rendu.js and checks that the two have not diverged. It is the rug of
// TODAY's plan (which has no decor): another plan puts its rugs in its decor (type "tapis", x, z, w, d), and this one is then not read.
export const TAPIS = [14.4, 1.6, 16.9, 4.6];
const TAPIS_PLAN = DECOR.filter(d => d.type === "tapis").map(d => ({ salle: d.salle, r: [d.x - (d.w || 1) / 2, d.z - (d.d || 1) / 2, d.x + (d.w || 1) / 2, d.z + (d.d || 1) / 2] }));

// ---------- Heights and volumes ----------
// The ceilings and the volumes are the plan's: lieu.js reads them from the rooms (D170 (d) 293), and this file used to carry a copy of its own
// (hall 5.6 m, Aether 7.0 m, the side rooms 3.2 m), which is dropped. The volumes only serve to justify the times and to derive the table of a
// room that the table below does not know.
export const HAUTEURS = HAUTEURS_PLAN;
export const VOLUMES = VOLUMES_PLAN;
/** The room the visitor arrives in (the plan's entrance): the room the layer starts from, and the default of every read of the table. */
export const SALLE_ENTREE = ENTREE.salle;

// ---------- The table ----------
// rt60: the T30 aimed at 500 Hz (s). rt60Boucle: the loop time of the delay network (s). fc: the lowpass of the loop (Hz).
// envoi: the send to the network, in dB, for the steps (pas), the figures (figure: the five small sounds of the rooms, and the
// leaks of the hall) and the glass (verre). They are values for a MONO send taken BEFORE the panner: the network's input forces one channel,
// so a stereo send arrives as 0.5 x (L + R) and R6 of the bench (--envoi) must then be played again with that send.
// humideSec: the aimed energy of the return of a lone step over its direct, in dB.
// sol and niveauSol: the floor of the room and its level (dB; the level is the one of the recipe in pas.js).
// echos: the two beaten echoes of state 1 ([ms, dB under the step]). emetteurs: where the room's sounds come from.
// The tail of a small room, to -40 dB under the step, measured by the bench's E3 with the network plugged for the whole render: about 0.66 x rt60Boucle (Game Development 0.56 s,
// Mondes 0.75, Photographie 0.52 for 0.846, 1.128 and 0.784), and E3 asks 0.5 s at most of the three small rooms. Game Development (0.846 -> 0.73) and Photographie (0.784 -> 0.71)
// were lowered for that (0.48 s and 0.47 s expected); Writing (0.495) sits at 0.48 s already, Aether (2.856) at 1.76 s, under the 2 s asked.
// The 0.66 is the ratio of -40 to -60 dB (2/3), true where the network alone shapes the tail (Game Development, Worlds, Photography); it does not hold
// where the steps and the echoes set a floor of their own (Writing: 0.48 / 0.495 = 0.97; Aether 0.62, hall 0.71). So the rule does not choose a value: the
// table's gate is the tail E3 reads in Edge. If Game Development or Photography read over 0.5 s, lower rt60Boucle by the tail read, not by the rule.
// The lowering also moves the sends' calibration (R6, --envoi) and the T30 per octave (R1, 2 kHz of Game Development): both are played again in Edge with this table.
// The sends were set again for the exact network (the worklet of reseau-worklet.js, tour 8): the old ones had been set on a graph of native Delay nodes that added
// one render quantum (128 samples) to some cycles and read 3 to 7 dB hotter than the exact computation. They now come from the kernel run in Node (mesure/noyau.mjs, R6:
// the wet energy of a lone step over its direct, three step seeds, mono send): hall -17.5 -> -12.8, Aether -12.7 -> -11.5, Game Development -14.8 -> -13.7, Worlds -15.7 -> -14.1,
// Photography -16.1 -> -14.9, Writing -17.6 -> -15.0, which puts R6 within 0.5 dB of humideSec in every room. Edge plays R6, file 12 and D1 again with the worklet.
// Set by measure on 28 October (Edge plays the worklet; mesure/reglage.mjs in Node gives the same R6 to 0.1 dB): the sends of the steps were centred on humideSec (R6 was +0.1 to +0.5 dB high in every room),
// Photography was left 0.9 dB high on purpose (its clarity C80 was 8.31 for a ceiling of 8.0: 7.91 now), and the fc of Game Development fell 6 % (3020 -> 2840: T30 at 2 kHz +18.8 % -> +14.1 % for 20 allowed, at 4 kHz -12.3 % -> -21.6 % for 30).
// The dose D1 is NOT met by this table: the steps alone read -57.86 dBFS(A) at 2.5 m/s (ceiling -58), see DECISIONS.md D170 (d) 99.
// The rows below were tuned by ear and by measure for the rooms of TODAY's plan (their ids and their volumes, `volume` in m3). A room of
// another plan that has the same id and about the same volume (5 %) takes its row; any other room has its row DERIVED from its volume, its
// floor and its kind (derivee, below): the rule is fitted on these six rows (loop time 1.8 s x (V / 1075)^0.36 x a factor for the floor;
// brightness 2800 Hz x sqrt(rt60 / 0.55); the sends and the wet energy follow log2(rt60 / 0.55); the first echo 1.95 ms per metre of
// the floor's side). An open-air space has almost no tail (0.15 s) and sends little to the network.
const VOLUME_REF = { hall: 1075.2, aether: 3696, jeux: 178.56, mondes: 195.84, photographie: 178.56, ecriture: 195.84 };
const REGLEES = {
  hall:         { volume: VOLUME_REF.hall, rt60: 1.8,  rt60Boucle: 1.836, fc: 5180, envoi: { pas: -13.2, figure: -9.2, verre: -15.2 }, humideSec: -1, sol: "pierre",    niveauSol: RECETTES.pierre.niveau,    echos: [[31, -12], [67, -18]] },
  aether:       { volume: VOLUME_REF.aether, rt60: 2.8,  rt60Boucle: 2.856, fc: 6040, envoi: { pas: -11.9, figure: -7.9,  verre: -13.9 }, humideSec: 2,  sol: "beton",     niveauSol: RECETTES.beton.niveau,     echos: [[46, -12], [101, -18]] },
  jeux:         { volume: VOLUME_REF.jeux, rt60: 0.78, rt60Boucle: 0.73,  fc: 2840, envoi: { pas: -14.0, figure: -10.0, verre: -16.0 }, humideSec: -5, sol: "beton",     niveauSol: RECETTES.beton.niveau,     echos: [[14, -12], [31, -18]] },
  mondes:       { volume: VOLUME_REF.mondes, rt60: 1.2,  rt60Boucle: 1.128, fc: 4110, envoi: { pas: -14.5, figure: -10.5, verre: -16.5 }, humideSec: -4, sol: "pierre",    niveauSol: RECETTES.pierre.niveau,    echos: [[17, -12], [37, -18]] },
  photographie: { volume: VOLUME_REF.photographie, rt60: 0.72, rt60Boucle: 0.71,  fc: 3810, envoi: { pas: -14.3, figure: -10.3, verre: -16.3 }, humideSec: -6, sol: "carrelage", niveauSol: RECETTES.carrelage.niveau, echos: [[13, -12], [29, -18]] },
  ecriture:     { volume: VOLUME_REF.ecriture, rt60: 0.55, rt60Boucle: 0.495, fc: 2800, envoi: { pas: -15.1, figure: -11.1, verre: -17.1 }, humideSec: -8, sol: "parquet",   niveauSol: RECETTES.parquet.niveau,   echos: [[11, -14], [24, -20]] },
};


const r2 = v => Math.round(v * 100) / 100;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));

// The floor as it is HEARD: the plan names many floors, pas.js knows five recipes. The tile and the oak are the darkroom's and the
// library's; the rug and the earth are soft; the rest is hard. (D170 (d) 293.)
// Gravel and earth are named by the plan (the courtyard, the garden): they are heard as the nearest of the five recipes (stone, a carpet's
// softness) until pas.js has a recipe of their own, which wants an ear and the bench's M4 window (D170 (d) 224); the row keeps the plan's own word in `solPlan`.
// Since step 4 (D170 (d) 272 to 279) the six floors of the final plan have recipes of their own in pas.js (gravel that crunches, earth and moss, brick, terrazzo, tiles, a rug);
// the oak is still the parquet recipe, and any word the plan makes up is heard as stone.
const SOL_ENTENDU = { pierre: "pierre", beton: "beton", moquette: "moquette", carrelage: "carrelage", parquet: "parquet", carreaux: "carreaux", chene: "parquet",
  tapis: "tapis", terre: "terre", terrazzo: "terrazzo", brique: "brique", gravier: "gravier" };
export const solEntendu = sol => SOL_ENTENDU[sol] || "pierre";
const FACTEUR_SOL = { pierre: 1.1, beton: 1.0, carrelage: 0.95, parquet: 0.8, moquette: 0.6, gravier: 1.0, terre: 0.6, brique: 1.05, terrazzo: 1.1, carreaux: 0.95, tapis: 0.6 };

// ---------- What the plan says of the sound of a space (son.par_espace, D170 (d) 223) ----------
// { sol, t60 } per space. A reverberation time of 0 (an open-air space has no tail), of NaN, or a negative or a text, is the FLOOR of 0.15 s, never 0:
// the network of delays refuses 0, and the mix of two rows takes the logarithm of the times (log 0 is -Infinity, 0 x -Infinity is NaN). A space the
// plan does not name, or names without a t60, takes the rule (volume, floor, kind).
export const PLANCHER_T60 = 0.15;
const SON_PLAN = DERIVE.son && DERIVE.son.par_espace && typeof DERIVE.son.par_espace === "object" ? DERIVE.son.par_espace : null;
const ligneDuPlan = id => SON_PLAN && typeof id === "string" && Object.prototype.hasOwnProperty.call(SON_PLAN, id) && SON_PLAN[id] && typeof SON_PLAN[id] === "object" ? SON_PLAN[id] : null;
/** The reverberation time the plan gives a space, at least PLANCHER_T60; undefined when it gives none. */
export function t60DuPlan(id) {
  const e = ligneDuPlan(id);
  if (!e || !Object.prototype.hasOwnProperty.call(e, "t60")) return undefined;
  return typeof e.t60 === "number" && Number.isFinite(e.t60) ? Math.max(PLANCHER_T60, e.t60) : PLANCHER_T60;
}
/** The floor the plan names for a space in its sound, or undefined. */
export function solDuPlan(id) { const e = ligneDuPlan(id); return e && typeof e.sol === "string" && e.sol ? e.sol : undefined; }

/**
 * The row of the table of a room the table does not know, from its volume, its floor and its kind (see the comment above REGLEES). `t60`, when the
 * plan gives one, replaces the rule's reverberation time; the rest of the row follows from it as it does from the rule's.
 */
export function derivee(s, t60) {
  const V = Math.max(20, VOLUMES[s.id] || 20), aire = (s.x1 - s.x0) * (s.z1 - s.z0), sol = solEntendu(s.sol), recette = RECETTES[sol];
  const e1 = Math.max(6, Math.round(1.95 * Math.sqrt(aire))), e2 = Math.round(e1 * 2.2);
  if (s.genre === "exterieur") {
    const t = t60 === undefined ? 0.15 : Math.max(PLANCHER_T60, t60);
    return { volume: V, rt60: t, rt60Boucle: t, fc: 3600, envoi: { pas: -24, figure: -20, verre: -26 }, humideSec: -20, sol, niveauSol: recette.niveau, echos: [[e1, -20], [e2, -28]] };
  }
  const rt60 = t60 === undefined ? borne(1.8 * Math.pow(V / 1075.2, 0.36) * FACTEUR_SOL[sol], 0.35, 3.4) : Math.max(PLANCHER_T60, t60), l = Math.log2(rt60 / 0.55), pas = borne(-15.2 + 1.5 * l, -17, -10);
  return {
    volume: V, rt60: r2(rt60), rt60Boucle: r2(rt60 * 1.02), fc: Math.round(borne(2800 * Math.sqrt(rt60 / 0.55), 2400, 6500)),
    envoi: { pas: r2(pas), figure: r2(pas + 4), verre: r2(pas - 2) }, humideSec: r2(borne(-8 + 4 * l, -10, 3)), sol, niveauSol: recette.niveau,
    echos: [[e1, -12], [e2, -18]],
  };
}

// ---------- Where the emitters of a room are ----------
// They come from the plan's works and decor, never from coordinates: the map of Aether, the speakers beside a PC's screen, the model of the
// museum, the trays along the wall nearest to the darkroom's work, the lectern, the water of a basin. Today's plan gives, number for number,
// what the table used to write by hand (the bench's M6 reads them).
const SON_DECOR = { bassin: 0.4, evier: 1.0 };
/** The emitters of a room, [{ x, y, z, ref }], from the works and the decor the plan puts in it. */
export function emetteursDe(s) {
  const sortie = [];
  for (const o of OEUVRES) {
    if (o.salle !== s.id) continue;
    if (o.type === "carte") sortie.push({ x: o.x, y: 1.62, z: o.z, ref: 4 });
    else if (o.type === "maquette") sortie.push({ x: o.x, y: 1.1, z: o.z, ref: 2 });
    else if (o.type === "pupitre") sortie.push({ x: o.x, y: 1.07, z: o.z, ref: 2 });
    else if (o.type === "cuves") for (const b of bacsDe(o, s)) sortie.push({ x: b.x, y: 0.97, z: b.z, ref: 2 });
    else if (o.type === "pc" && o.ecran && o.assise) for (const h of reperePc(o).haut) sortie.push({ x: h.x, y: 0.85, z: h.z, ref: 2 });
  }
  for (const d of DECOR) if (d.salle === s.id && SON_DECOR[d.type] !== undefined) sortie.push({ x: d.x, y: SON_DECOR[d.type], z: d.z, ref: 2 });
  return sortie;
}

/** The row of the table for a room of the plan: the tuned one when the room is the one it was tuned for, else the derived one; the emitters are the plan's. */
function ligne(s) {
  const t60 = t60DuPlan(s.id), solPlan = solDuPlan(s.id), r = REGLEES[s.id];
  // the tuned row serves the room it was tuned for (same name, volume within 5 %) unless the plan asks another reverberation time (more than 5 % away)
  const ok = r && s.genre !== "exterieur" && Math.abs(VOLUMES[s.id] / r.volume - 1) <= 0.05 && (t60 === undefined || Math.abs(t60 / r.rt60 - 1) <= 0.05);
  const { volume, ...reste } = ok ? r : derivee(solPlan ? { ...s, sol: solPlan } : s, t60);
  const nom = solPlan || s.sol;
  return { ...reste, ...(!ok && nom && solEntendu(nom) !== nom ? { solPlan: nom } : {}), emetteurs: emetteursDe(s) };   // a floor heard as another keeps the plan's word
}
export const ACOUSTIQUE = Object.fromEntries(SALLES.map(s => [s.id, ligne(s)]));

// ---------- Doors ----------
// The doors are the plan's, any two rooms apart: GRAPHE.portes ({ de, vers, mx, mz, nx, nz (from de into vers), largeur }). A room has one
// door or five; a door of type baie is as good as any: sound goes through all of them, and a window is not a way (murs.js says what it lets by).
const DOORS = GRAPHE.portes;
/** The rooms a room has doors to, in the plan's order, once each. */
export const voisinesDe = id => [...new Set((GRAPHE.voisins[id] || []).map(v => v.vers))];
/** A room with two doors or more is a crossing (the hall): the others' figures leak into it. */
export const estCarrefour = id => (GRAPHE.voisins[id] || []).length >= 2;

/**
 * The centre of a door of room `salleId` and its opening: { x, z, demiLargeur, nx, nz } (nx, nz: the unit normal, pointing INTO that room).
 * With a point (x, z) it is the door that joins the room to the room of that point (the nearest if several; the nearest of the room's
 * doors when the point is not next to it); without, the first door of the room. null for a room without a door.
 */
export function centrePorte(salleId, x, z) {
  const depuis = x === undefined ? null : salleEn(x, z);
  let meilleure = null, dmin = Infinity;
  for (const pass of depuis ? [true, false] : [false]) {
    for (const p of DOORS) {
      const dedans = p.vers === salleId ? 1 : p.de === salleId ? -1 : 0;
      if (!dedans) continue;
      if (pass && (dedans === 1 ? p.de : p.vers) !== depuis.id) continue;
      const d = x === undefined ? 0 : Math.hypot(p.mx - x, p.mz - z);
      if (d < dmin) { dmin = d; meilleure = { p, dedans }; }
    }
    if (meilleure) break;
  }
  if (!meilleure) return null;
  const { p, dedans } = meilleure;
  return { x: p.mx, z: p.mz, demiLargeur: p.largeur / 2, nx: p.nx * dedans, nz: p.nz * dedans };
}

const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const FONDU = 1.5;     // m: the weight of a door falls to nothing 1.5 m from its plane and 1.5 m beyond the edges of its opening

/** Closeness of a door to a point, 0..1: 1 on the opening's plane, falling to 0 at 1.5 m from the plane and 1.5 m from the opening's edges. */
function proximite(p, x, z) {
  const s = (x - p.mx) * p.nx + (z - p.mz) * p.nz, t = Math.abs((x - p.mx) * -p.nz + (z - p.mz) * p.nx);
  const lateral = smooth(1 - Math.max(0, t - p.largeur / 2) / FONDU);
  return lateral * smooth(1 - Math.abs(s) / FONDU);
}

/**
 * The room a point is in and the weights of its sound: `{ salle, voisine, w: [wSalle, wVoisine] }`, ids of the rooms. The room
 * where the point is weighs 1; the neighbour (the room behind the nearest door of THAT room, whichever the two rooms) weighs the closeness
 * of that door; then both are brought to equal power (the squares add up to 1). Off the plan: `{ salle: null, voisine: null, w: [1, 0] }`.
 * (lieu.js has the light's and the air's weights, with their own widths; the sound keeps these, tuned by ear.)
 */
export function poidsSalles(x, z) {
  const s = salleEn(x, z);
  if (!s) return { salle: null, voisine: null, w: [1, 0] };
  let voisine = null, prox = 0;
  for (const p of DOORS) {
    if (p.de !== s.id && p.vers !== s.id) continue;       // a room feels its own doors
    const k = proximite(p, x, z);
    if (k > prox) { prox = k; voisine = p.de === s.id ? p.vers : p.de; }
  }
  const n = Math.sqrt(1 + prox * prox);
  return { salle: s.id, voisine: prox > 0 ? voisine : null, w: [1 / n, prox / n] };
}

const logMoy = (a, b, w, key) => Math.exp(w[0] * Math.log(a[key]) + w[1] * Math.log(b[key]));
/**
 * The sound of the museum at a point: the loop time and the brightness (means of logarithms), the sends (means in dB), each
 * weighted by the square of the weights of `poidsSalles` (so the weights add up to 1). Returns { rt60, fc, envoi, poids }.
 */
export function melange(x, z) {
  const poids = poidsSalles(x, z), a = ACOUSTIQUE[poids.salle || SALLE_ENTREE], b = ACOUSTIQUE[poids.voisine || poids.salle || SALLE_ENTREE], w = poids.w.map(v => v * v);
  const t = {};
  for (const k of ["pas", "figure", "verre"]) t[k] = w[0] * a.envoi[k] + w[1] * b.envoi[k];
  return { rt60: logMoy(a, b, w, "rt60Boucle"), fc: logMoy(a, b, w, "fc"), envoi: t, poids };
}

// ---------- The ambience of a room that the sound layer does not know ----------
// The layer keeps the bed (a low note, an air) and the figure of the six rooms of today; any other room of the plan has its own, derived:
// the bigger the room the lower the note, an open-air space has a bright air and a breath of wind, the figure follows the floor.
const MOTIF_SOL = { pierre: "souffle", beton: "cloche", moquette: "arpege", carrelage: "goutte", parquet: "page", carreaux: "goutte", terrazzo: "souffle", tapis: "arpege", brique: "souffle", gravier: "souffle", terre: "souffle" };
/** { root (Hz), air (Hz), motif, tous: [min, max] (s) } for a room of the plan; the motif of a crossing is "fuite" (the neighbours' figures come through the doors). */
export function ambianceDe(id) {
  const s = SALLES.find(e => e.id === id);
  if (!s) return null;
  const V = Math.max(20, VOLUMES[id] || 20), root = Math.round(borne(100 - 11 * Math.log2(V / 180), 45, 115) * 100) / 100;
  if (s.genre === "exterieur") return { root, air: 1700, motif: "souffle", tous: [9, 15] };
  if (s.genre === "transit") return { root, air: 700, motif: estCarrefour(id) ? "fuite" : null, tous: [20, 32] };
  // A room whose plan gives its drop to the building's life (the darkroom's irregular drop, 30 to 90 s) has no figure of its own: the life plays it (emetteurs.js creerVie).
  const motif = estCarrefour(id) ? "fuite" : (gouttesDuPlan().has(id) ? null : MOTIF_SOL[solEntendu(s.sol)]);
  return { root, air: Math.round(borne(1500 - 160 * Math.log2(V / 180), 600, 1500)), motif, tous: [7, 13] };
}

// ---------- Floors ----------
const dansRect = (r, x, z) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
const dansTapis = (salleId, x, z) => (PLAN_D_AUJOURDHUI && salleId === "jeux" && dansRect(TAPIS, x, z)) || TAPIS_PLAN.some(k => k.salle === salleId && dansRect(k.r, x, z));
/**
 * The floor under the foot: "pierre" | "beton" | "moquette" | "carrelage" | "parquet". Carpet only on a rug (Game Development's in today's
 * plan, the decor's "tapis" in another). `varies` is SOLS_VARIES unless a test gives another value: false gives stone everywhere but the rugs.
 * The floor of a room is the one the plan names (solEntendu), through its row of the table.
 */
export function solEn(salleId, x, z, varies = SOLS_VARIES) {
  if (dansTapis(salleId, x, z)) return "moquette";
  if (!varies) return "pierre";
  return (ACOUSTIQUE[salleId] || ACOUSTIQUE[SALLE_ENTREE]).sol;
}

// ---------- Where the glass is heard ----------
// The y (m) by kind of exhibit: showcases 1.3; panels and frames 1.5; the map, the model and the trays 1.0; the book where it
// stands, 1.36; the lectern 1.07; the chair is the sitting eye of the PC; "pc" is its screen.
const Y_VERRE = { vitrine: 1.3, panneau: 1.5, cadre: 1.5, carte: 1.0, maquette: 1.0, cuves: 1.0, pupitre: 1.07 };
/** Where the glass of an exhibit is heard: { x, y, z } in metres, or null for an unknown id. "pc-chaise" is the sitting eye; "pc" its screen. */
export function positionVerre(id) {
  const pc = OEUVRES.find(o => o.id === "pc");
  if (id === "pc-chaise") return { x: pc.assise.x, y: pc.assise.y, z: pc.assise.z };
  if (id === "pc") return { x: pc.ecran.x, y: pc.ecran.y, z: pc.ecran.z };
  const o = OEUVRES.find(e => e.id === id);
  if (!o) return null;
  if (o.type === "livre") return { x: o.x, y: o.y ?? 1.36, z: o.z };
  const y = Y_VERRE[o.type];
  return y === undefined ? null : { x: o.x, y, z: o.z };
}

// ---------- The life of the building (son.vie_du_batiment, D170 (d) 276) ----------
// The plan says it in a sentence (few sounds, far, never twice in a row: radiators that tick, a pipe, water in the downpipe on rainy days, a door shutting far away, at the start the latch of the
// street door); the places come from its decor and its rooms, never from coordinates written here. Without the key (today's plan, the draft B) the building has no life: nothing here is read.
function viePrevue() { return !!(DERIVE.son && DERIVE.son.vie === true); }       // plan.js keeps a flag of the plan's `son.vie_du_batiment` (the prose is in plan-reserve.js)
/** The spaces whose "lit" (what the plan says they sound like) names a drop (plan.js: `goutte`): the rooms whose drop the life plays. Empty when the plan has no life. */
export function gouttesDuPlan() {
  const s = new Set();
  if (!viePrevue()) return s;
  for (const [id, e] of Object.entries(SON_PLAN || {})) if (e && e.goutte === true && SALLES.some(r => r.id === id)) s.add(id);
  return s;
}
/**
 * The places of the building's life: { actif, porteRue, radiateurs, tuyaux, descentes, portes, gouttes }, each a list of { salle, x, z } (porteRue one, or null).
 * portes are the doors that may close far away: the plan's doors that stay shut (decor "porte-fermee") and the middle of every door of its graph.
 */
export function sourcesDeVie() {
  const vide = { actif: false, porteRue: null, radiateurs: [], tuyaux: [], descentes: [], portes: [], gouttes: [] };
  if (!viePrevue()) return vide;
  const de = type => DECOR.filter(d => d.type === type && Number.isFinite(d.x) && Number.isFinite(d.z)).map(d => ({ salle: d.salle, x: d.x, z: d.z }));
  const rue = DECOR.find(d => d.type === "porte" && d.salle === ENTREE.salle && Number.isFinite(d.x) && Number.isFinite(d.z));
  const gouttes = [...gouttesDuPlan()].map(id => { const e = (ACOUSTIQUE[id].emetteurs || [])[0], s = SALLES.find(r => r.id === id); return { salle: id, x: e ? e.x : (s.x0 + s.x1) / 2, z: e ? e.z : (s.z0 + s.z1) / 2 }; });
  return {
    actif: true, porteRue: rue ? { salle: rue.salle, x: rue.x, z: rue.z } : null,
    radiateurs: de("radiateur"), tuyaux: de("tuyau"), descentes: de("descente-eau"), gouttes,
    portes: [...de("porte-fermee"), ...DOORS.map(p => ({ salle: p.de, x: p.mx, z: p.mz }))],
  };
}

// ---------- The voice of AlmaS in a room (almas.voix, D170 (d) 278) ----------
// Her voice takes the room's reverberation (espace.js sends it to the network at the level of the room's figures); in the library and the darkroom it loses 8 dB and darkens; in the garden
// it is silent as long as the visitor is there. By the room's id (the rooms of every plan that has them).
export const VOIX_SALLE = { ecriture: { gainDb: -8, fc: 2400 }, photographie: { gainDb: -8, fc: 2400 } };
export const VOIX_MUETTE = ["jardin"];
export const VOIX_FC_LIBRE = 20000;
/** { gain (linear), fc (Hz), muette } of the voice in a room; an unknown room, or none, is the open voice. */
export function voixDeSalle(id) {
  if (VOIX_MUETTE.includes(id)) return { gain: 0, fc: VOIX_FC_LIBRE, muette: true };
  const v = VOIX_SALLE[id];
  return { gain: v ? Math.pow(10, v.gainDb / 20) : 1, fc: v ? v.fc : VOIX_FC_LIBRE, muette: false };
}
