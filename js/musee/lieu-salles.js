// The rooms of the place, read from the plan (tiers 1 and 2): what each room is made of (its floor, its walls, its ceiling), what its
// openings are (doors, windows, skylights), how it is cut in cells that carry their own lamps, and the geometry of its walls with their
// openings, its ceilings, its skylights, its glass, its door and window frames, the fixtures of its lamps; and the floors' baked dark.
// Pure: no DOM, no GL, no clock, no import of the building (the caller gives it), so Node can play it on any plan
// (_outils/qa/lieu-plan-2026-11-03/mesure). Units are metres, x to the east, z to the south, y up. The vertices are those of lieu-formes.js.
// (D170 (d) 200 to 209.)
import { Q, B, CYL, M, KIND, lumiere, MATIERES, DISQUE } from "./lieu-formes.js?v=20261103-r1";

const EPS = 1e-6;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- The floors (C4, C7, C10): code = the drawing's pattern; K = the share of reflection ----------
export const CODE_SOL = Object.freeze({ pierre: 0, beton: 1, carreaux: 2, chene: 3, brique: 4, terrazzo: 5, tapis: 6, gravier: 7, terre: 8, carrelage: 2, parquet: 3, moquette: 6 });
const REFLET_SOL = Object.freeze({ beton: 0.4, carreaux: 0.8, chene: 0.12, brique: 0, terrazzo: 0.5, tapis: 0, gravier: 0, terre: 0 });
export const ROLE_SOL = Object.freeze({ pierre: "sol.pierre-hall", beton: "sol.beton", carreaux: "sol.carreaux", chene: "sol.parquet", brique: "sol.brique", terrazzo: "sol.terrazzo", tapis: "sol.tapis-laine", gravier: "sol.gravier", terre: "sol.terre-mousse" });
export const nomSol = sol => (sol in CODE_SOL ? (sol === "carrelage" ? "carreaux" : sol === "parquet" ? "chene" : sol === "moquette" ? "tapis" : sol) : "pierre");

// ---------- The walls (C7): the plan's name of a wall matter -> its kind and colour ----------
export const MATIERES_MUR = Object.freeze({
  chaux: M([0.42, 0.4, 0.37], 0.85, KIND.PLATRE), pierre: M([0.1, 0.095, 0.09], 0.7, KIND.PIERRE), "beton-banche": M([0.12, 0.12, 0.125], 0.75, KIND.BETON),
  brique: M([0.13, 0.05, 0.035], 0.7, KIND.BRIQUE), faience: M([0.5, 0.5, 0.48], 0.15, KIND.FAIENCE), "platre-gris": M([0.16, 0.16, 0.17], 0.85, KIND.PLATRE),
  "platre-taupe": M([0.2, 0.17, 0.15], 0.85, KIND.PLATRE), cloture: M([0.09, 0.04, 0.03], 0.9, KIND.BRIQUE),
});
export const ROLE_MUR = Object.freeze({ chaux: "mur.chaux", pierre: "mur.pierre-appareillee", "beton-banche": "mur.beton-banche", brique: "mur.brique", faience: "mur.faience", "platre-gris": "mur.platre-gris", "platre-taupe": "mur.platre-taupe", cloture: "mur.cloture" });
const PLAFOND = M([0.3, 0.29, 0.28], 0.95, KIND.PLAFOND), TOIT = M([0.02, 0.02, 0.022], 0.95, KIND.PLAFOND), BOIS_SOMBRE = M([0.03, 0.02, 0.014], 0.6, KIND.BOIS);
const ACIER = MATIERES.ACIER_NOIR, VERRE = M([1, 1, 1], 0.03, KIND.LAQUE, 0);
const assombri = (m, k) => M(m.c.map(v => v * k), m.r, m.k, m.e);

/** The matter of a room's walls: the plan's (`murs_matiere`), else by its floor and its kind (C7). */
export function murDeSalle(s) {
  if (s.murs_matiere && s.murs_matiere in MATIERES_MUR) return s.murs_matiere;
  if (s.genre === "exterieur") return "cloture";
  const sol = nomSol(s.sol || "pierre");
  if (sol === "pierre") return s.genre === "transit" ? "pierre" : "chaux";
  return { terrazzo: "chaux", beton: "beton-banche", brique: "brique", carreaux: "faience", tapis: "platre-gris", chene: "platre-taupe" }[sol] || "chaux";
}
const PLAFONDS = new Set(["plat", "verriere", "lanterneau", "oculus", "poutrelles", "caissons", "ciel"]);

// ---------- Light by kind of room (1.4) ----------
const AMBIANTE_GENRE = { jour: [0.02, 0.021, 0.028], lampes: [0.009, 0.008, 0.008], mixte: [0.014, 0.013, 0.016], rouge: [0.005, 0.0011, 0.0008] };
const DEHORS_AMBIANTE = [0.03, 0.034, 0.05];
const CIEL_AMB = [0.35, 0.22, 0.2];

const aireOuv = o => o.aire;

/**
 * Reads the plan: { salles, ouvertures, cellules, par (Map id -> room), parCellule (Map id -> cell), cotes }.
 * `bat` is the building (batiment.js): SALLES, DERIVE (the pieces of wall), GRAPHE, FENETRES, VERRIERES, CLOISONS, DECOR, OEUVRES.
 * `opt.cellule` = the longest side of a cell (8 m; 6 m at tier 1).
 */
export function analyserPlan(bat, opt = {}) {
  const cellMax = opt.cellule || 8;
  const derive = bat.DERIVE;
  const salles = bat.SALLES.map(s => {
    const dehors = s.genre === "exterieur";
    const ambiance = dehors ? "jour" : ["jour", "lampes", "mixte", "rouge"].includes(s.ambiance) ? s.ambiance : (s.lumiere ? "rouge" : "lampes");
    const sol = nomSol(s.sol || "pierre");
    const plafondType = dehors ? "ciel" : PLAFONDS.has(s.plafond) ? s.plafond : "plat";
    const murMatiere = murDeSalle(s);
    const pas = dehors ? cellMax * 1.5 : cellMax;               // an open-air space has few lamps and plain faces: larger cells, fewer draws
    const nx = Math.max(1, Math.ceil((s.x1 - s.x0) / pas - 1e-9)), nz = Math.max(1, Math.ceil((s.z1 - s.z0) / pas - 1e-9));
    return {
      id: s.id, nom: s.nom, genre: s.genre || "contenu", dehors, ambiance, sol, solCode: CODE_SOL[sol], reflet: sol === "pierre" ? (s.genre === "transit" ? 0.25 : 0.55) : REFLET_SOL[sol] ?? 0,
      role: ROLE_SOL[sol], murMatiere, roleMur: ROLE_MUR[murMatiere], plafond: { type: plafondType, trous: [], oculus: null }, H: s.h, x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1,
      aire: (s.x1 - s.x0) * (s.z1 - s.z0), nx, nz, teinte: s.teinte, air: s.air, lumiereRouge: s.lumiere, ouvert: 0,
    };
  });
  const par = new Map(salles.map(s => [s.id, s]));
  const salleEn = (x, z, tol = 0) => salles.find(s => x >= s.x0 - tol && x <= s.x1 + tol && z >= s.z0 - tol && z <= s.z1 + tol) || null;

  const ouvertures = [];
  for (const p of bat.GRAPHE.portes) {
    ouvertures.push({ type: "porte", genre: p.type || "arche", id: p.id, salle: p.de, vers: p.vers, axe: p.axe, c: p.c, a: p.a, b: p.b, y0: 0, y1: p.haut, e: p.e, nx: p.nx, nz: p.nz, aire: (p.b - p.a) * p.haut, sur: null });
  }
  for (const [i, f] of bat.FENETRES.entries()) {
    const sans = f.claustra || f.fente || f.ouverte;
    ouvertures.push({ type: "fenetre", genre: f.claustra ? "claustra" : f.fente ? "fente" : f.ouverte ? "ouverte" : "vitree", id: `fenetre-${i}`, salle: f.salle, vers: f.vers, axe: f.axe, c: f.c, a: f.a, b: f.b, y0: f.allege, y1: f.haut,
      e: 0.3, nx: f.nx, nz: f.nz, aire: (f.b - f.a) * (f.haut - f.allege), sur: f.sur || null, sansVerre: !!sans });
  }
  for (const [i, v] of bat.VERRIERES.entries()) {
    const S = par.get(v.salle);
    const o = { type: "verriere", genre: v.type, id: `verriere-${i}`, salle: v.salle, vers: null, x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1, y0: S.H, y1: S.H, aire: (v.x1 - v.x0) * (v.z1 - v.z0), sur: "ciel" };
    ouvertures.push(o);
    if (v.type === "oculus") S.plafond.oculus = { x: (v.x0 + v.x1) / 2, z: (v.z0 + v.z1) / 2, r: Math.min(v.x1 - v.x0, v.z1 - v.z0) / 2 };
    else S.plafond.trous.push([v.x0, v.z0, v.x1, v.z1]);
  }
  // The thickness of a window is the wall's: the piece it stands in.
  for (const o of ouvertures) if (o.type === "fenetre") { const p = derive.pieces.find(q => q.axe === o.axe && Math.abs(q.c - o.c) < EPS && o.a >= q.a - EPS && o.b <= q.b + EPS); o.e = p ? p.e : 0.3; }

  // Light, per room: the ambient, the exposure, the cove (1.4). The share of openings to the outside lifts the ambient.
  for (const s of salles) {
    const ciel = ouvertures.filter(o => o.salle === s.id && (o.type === "verriere" || (o.type === "fenetre" && (o.sur === "ciel" || o.vers === null || par.get(o.vers)?.dehors))));
    s.ouvert = ciel.reduce((n, o) => n + aireOuv(o), 0);
    const ratio = s.aire > 0 ? s.ouvert / s.aire : 0;
    const base = s.dehors ? DEHORS_AMBIANTE : AMBIANTE_GENRE[s.ambiance];
    s.ambiante = base.map((v, i) => (s.dehors ? v : Math.min(v * 1.4, v + 0.06 * ratio * CIEL_AMB[i])));
    s.exposition = s.dehors ? (s.sol === "terre" ? 1.25 : 1.0) : s.ambiance === "jour" ? 1.0 : s.ambiance === "lampes" ? 1.3 : s.ambiance === "rouge" ? 1.05 : 1.1 + 0.1 * clamp(1 - 6 * ratio, 0, 1);
    const ciel_ = s.plafond.type === "verriere" || s.plafond.type === "oculus" || s.plafond.type === "lanterneau";
    s.corniche = s.dehors ? null : s.ambiance === "jour" ? { lumiere: "ciel", k: 0.1 } : s.ambiance === "rouge" ? { lumiere: "rouge", k: 0.14 }
      : s.ambiance === "mixte" && ciel_ ? { lumiere: "ciel", k: 0.12 } : { lumiere: "chaud", k: s.sol === "chene" ? 0.25 : 0.2 };
  }

  const cellules = [];
  for (const s of salles) {
    s.cellules = [];
    for (let j = 0; j < s.nz; j++) for (let i = 0; i < s.nx; i++) {
      const w = (s.x1 - s.x0) / s.nx, d = (s.z1 - s.z0) / s.nz;
      const c = { id: `${s.id}:${i}.${j}`, salle: s.id, i, j, x0: s.x0 + i * w, z0: s.z0 + j * d, x1: s.x0 + (i + 1) * w, z1: s.z0 + (j + 1) * d, H: s.H };
      s.cellules.push(c); cellules.push(c);
    }
  }
  // What stops the sight: the walls less their doors and windows (whatever their height), the cloisons; each with its height.
  const vue = [];
  for (const p of derive.pieces) {
    const coupes = ouvertures.filter(o => o.axe === p.axe && Math.abs(o.c - p.c) < EPS && o.a >= p.a - p.e / 2 - EPS && o.b <= p.b + p.e / 2 + EPS && o.type !== "verriere").map(o => [o.a, o.b]);
    for (const [u, v] of soustraireIntervalles(p.a - p.e / 2, p.b + p.e / 2, coupes)) vue.push({ r: p.axe === "h" ? [u, p.c - p.e / 2, v, p.c + p.e / 2] : [p.c - p.e / 2, u, p.c + p.e / 2, v], h: p.haut });
  }
  for (const k of derive.cloisons) vue.push({ r: k.rect, h: 2.5 });
  return { salles, ouvertures, cellules, par, parCellule: new Map(cellules.map(c => [c.id, c])), salleEn, vue, opt: { cellule: cellMax } };
}

function soustraireIntervalles(a, b, coupes) {
  let morceaux = [[a, b]];
  for (const [c0, c1] of coupes) {
    const suite = [];
    for (const [u, v] of morceaux) {
      if (c1 <= u + EPS || c0 >= v - EPS) { suite.push([u, v]); continue; }
      if (c0 > u + EPS) suite.push([u, c0]);
      if (c1 < v - EPS) suite.push([c1, v]);
    }
    morceaux = suite;
  }
  return morceaux;
}
/** Is the segment from the eye to the target stopped by a wall? (2D walls with their height: the ray's height at the wall's first side.) */
function arrete(vue, ex, ey, ez, tx, ty, tz) {
  const dx = tx - ex, dz = tz - ez;
  for (let i = 0; i < vue.length; i++) {
    const r = vue[i].r;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (ex < r[0] || ex > r[2]) continue; }
    else { let ta = (r[0] - ex) / dx, tb = (r[2] - ex) / dx; if (ta > tb) { const t = ta; ta = tb; tb = t; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; }
    if (t0 > t1) continue;
    if (Math.abs(dz) < 1e-9) { if (ez < r[1] || ez > r[3]) continue; }
    else { let ta = (r[1] - ez) / dz, tb = (r[3] - ez) / dz; if (ta > tb) { const t = ta; ta = tb; tb = t; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; }
    if (t0 > t1 || t0 >= 1) continue;
    if (ey + (ty - ey) * t0 < vue[i].h) return true;
  }
  return false;
}
/**
 * The cells that can be seen from an eye: the cells of its own room, and those a ray from the eye reaches (through the doors and windows)
 * at one of five points, at the height of the eye's level or of the ceiling's. Conservative: a window is open at any height.
 */
export function cellulesVisibles(lieu, ex, ey, ez) {
  const out = new Set(), ici = lieu.salleEn(ex, ez);
  for (const c of lieu.cellules) {
    if (ici && c.salle === ici.id) { out.add(c.id); continue; }
    const w = c.x1 - c.x0, d = c.z1 - c.z0;
    let vu = false;
    for (const [fx, fz] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
      for (const y of [1.2, c.H * 0.85]) if (!arrete(lieu.vue, ex, ey, ez, c.x0 + w * fx, y, c.z0 + d * fz)) { vu = true; break; }
      if (vu) break;
    }
    if (vu) out.add(c.id);
  }
  // What the eye sees through a door or a window: the cells beyond it that the frame's wedge crosses (the rays above can miss a cell seen at an angle).
  for (const o of lieu.ouvertures) {
    if (o.type === "verriere") continue;
    const h = o.axe === "h", c = o.c, along = h ? ez : ex, across = h ? ex : ez;
    const sgn = Math.sign(c - along);
    if (!sgn) continue;
    let clair = false;
    for (const fr of [0.15, 0.5, 0.85]) {
      for (const y of [1, 2]) {
        if (!arrete(lieu.vue, ex, ey, ez, h ? o.a + (o.b - o.a) * fr : c, y, h ? c : o.a + (o.b - o.a) * fr)) { clair = true; break; }
      }
      if (clair) break;
    }
    if (!clair) continue;
    const pres = Math.abs(c - along) < 1 && across > o.a - 1 && across < o.b + 1;
    const d1x = (h ? o.a : c) - ex, d1z = (h ? c : o.a) - ez, d2x = (h ? o.b : c) - ex, d2z = (h ? c : o.b) - ez, s = Math.sign(d1x * d2z - d1z * d2x) || 1;
    for (const k of lieu.cellules) {
      if (out.has(k.id) || (ici && k.salle === ici.id)) continue;
      // the cell's rectangle clipped to the far side of the opening (14 m deep at most), then to the wedge through its two ends; a sliver under 1 m2 is not drawn
      let poly = [[k.x0, k.z0], [k.x1, k.z0], [k.x1, k.z1], [k.x0, k.z1]];
      poly = couper(poly, h ? 0 : sgn, h ? sgn : 0, sgn * c);
      poly = couper(poly, h ? 0 : -sgn, h ? -sgn : 0, -(sgn * c + 14));
      if (!pres) {
        poly = couper(poly, -s * d1z, s * d1x, -s * d1z * ex + s * d1x * ez);
        poly = couper(poly, s * d2z, -s * d2x, s * d2z * ex - s * d2x * ez);
      }
      if (poly.length < 3 || aire(poly) < 0.25) continue;
      // ... and only if the eye reaches a point of that piece (its middle, its corners drawn in a little): a wedge cell hidden behind another wall is not drawn
      const mx = poly.reduce((n, q) => n + q[0], 0) / poly.length, mz = poly.reduce((n, q) => n + q[1], 0) / poly.length;
      let vu = false;
      for (const [qx, qz] of [[mx, mz], ...poly.map(q => [mx + (q[0] - mx) * 0.9, mz + (q[1] - mz) * 0.9])]) {
        for (const y of [1.2, k.H * 0.85]) if (!arrete(lieu.vue, ex, ey, ez, qx, y, qz)) { vu = true; break; }
        if (vu) break;
      }
      if (vu) out.add(k.id);
    }
  }
  return out;
}
/** A convex polygon kept where nx*x + nz*z >= d (Sutherland-Hodgman, one half-plane). */
function couper(poly, nx, nz, d) {
  const sortie = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + nz * a[1] - d, db = nx * b[0] + nz * b[1] - d;
    if (da >= 0) sortie.push(a);
    if ((da >= 0) !== (db >= 0)) { const u = da / (da - db); sortie.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  }
  return sortie;
}

/** The cell of a point (the nearest cell of the room when given, else of the room that holds it, else the nearest of all). */
export function celluleEn(lieu, x, z, salle) {
  const s = (salle && lieu.par.get(salle)) || lieu.salleEn(x, z, 1e-6);
  const liste = s ? s.cellules : lieu.cellules;
  let best = null, dmin = Infinity;
  for (const c of liste) {
    const d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
    if (d < dmin - 1e-9) { dmin = d; best = c; }
  }
  return best;
}
/** A target for the geometry: `cible(x, z, salle?)` -> { opaque, verre, salle, cellule }, one pair of arrays a cell (made by this call). */
export function creerCibles(lieu) {
  const parCellule = new Map(lieu.cellules.map(c => [c.id, { opaque: [], verre: [], salle: c.salle, cellule: c.id }]));
  const cible = (x, z, salle) => parCellule.get(celluleEn(lieu, x, z, salle).id);
  return { cible, parCellule };
}

// ---------- Rectangles ----------
/** A rectangle [x0, z0, x1, z1] less rectangles: the rectangles left. */
export function soustraireRects(r, trous) {
  let reste = [r];
  for (const t of trous) {
    const suite = [];
    for (const q of reste) {
      const ix0 = Math.max(q[0], t[0]), iz0 = Math.max(q[1], t[1]), ix1 = Math.min(q[2], t[2]), iz1 = Math.min(q[3], t[3]);
      if (ix1 - ix0 <= EPS || iz1 - iz0 <= EPS) { suite.push(q); continue; }
      if (iz0 - q[1] > EPS) suite.push([q[0], q[1], q[2], iz0]);
      if (q[3] - iz1 > EPS) suite.push([q[0], iz1, q[2], q[3]]);
      if (ix0 - q[0] > EPS) suite.push([q[0], iz0, ix0, iz1]);
      if (q[2] - ix1 > EPS) suite.push([ix1, iz0, q[2], iz1]);
    }
    reste = suite;
  }
  return reste;
}

// ---------- The walls with their openings (1.3, 1.6) ----------
const FACETTES_ARC = 8;
/** The opening's top at position u (an arch is lowered, `flèche` min(0.35 L, 0.6), in eight segments). */
function profilHaut(o, u) {
  if (o.type !== "porte" || o.genre !== "arche") return o.y1;
  const L = o.b - o.a, f = Math.min(0.35 * L, 0.6), t = 2 * (u - (o.a + o.b) / 2) / L;
  return o.y1 - f + f * Math.sqrt(Math.max(0, 1 - t * t));
}
const noeudsOuverture = o => {
  const n = [o.a, o.b];
  if (o.type === "porte" && o.genre === "arche") for (let i = 1; i < FACETTES_ARC; i++) n.push(o.a + (o.b - o.a) * i / FACETTES_ARC);
  return n;
};
const point3 = (axe, u, y, v) => (axe === "h" ? [u, y, v] : [v, y, u]);
const normale = (axe, s) => (axe === "h" ? [0, 0, s] : [s, 0, 0]);

/**
 * The geometry of the building without the objects and the lamps' fixtures, into the target.
 * Returns { oculus: [{ x, z, r, salle, cellule }], pas: number of vertices a kind of thing }.
 */
export function batirSalles(lieu, bat, ciblage, palier = 2) {
  const { cible } = ciblage;
  const derive = bat.DERIVE, sorties = { oculus: [], faces: 0 };
  const mat = id => MATIERES_MUR[id] || MATIERES_MUR.chaux;
  const piece = p => p;
  // ---- the pieces of wall: two faces each
  for (const p of derive.pieces.map(piece)) {
    const ouvs = lieu.ouvertures.filter(o => o.axe === p.axe && Math.abs(o.c - p.c) < EPS && o.a >= p.a - p.e / 2 - EPS && o.b <= p.b + p.e / 2 + EPS && (o.type === "porte" || o.type === "fenetre"));
    const milieu = (p.a + p.b) / 2, lat = p.e / 2 + 0.4;
    const salleDeCote = s => {
      const [x, z] = p.axe === "h" ? [milieu, p.c + s * lat] : [p.c + s * lat, milieu];
      return lieu.salleEn(x, z);
    };
    const cotes = [-1, 1].map(s => ({ s, salle: salleDeCote(s) }));
    const batie = cotes.map(c => c.salle).filter(x => x && !x.dehors);
    const facade = batie.length ? mat(batie.sort((u, v) => v.H - u.H)[0].murMatiere) : mat("cloture");
    for (const { s, salle } of cotes) {
      if (!salle) continue;                                    // the building's outer side: nobody sees it
      const Hf = salle.dehors ? p.haut : Math.min(salle.H, p.haut);
      const M0 = salle.dehors ? assombri(facade, 0.8) : mat(salle.murMatiere);
      const coupes = new Set([p.a, p.b]);
      for (const o of ouvs) for (const u of noeudsOuverture(o)) if (u > p.a + EPS && u < p.b - EPS) coupes.add(u);
      for (const c of salle.cellules) { const u = p.axe === "h" ? c.x0 : c.z0; if (u > p.a + EPS && u < p.b - EPS) coupes.add(u); }
      const us = [...coupes].sort((x, y) => x - y);
      const vFace = p.c + s * p.e / 2, n = normale(p.axe, s);
      for (let i = 0; i + 1 < us.length; i++) {
        const u0 = us[i], u1 = us[i + 1];
        if (u1 - u0 < EPS) continue;
        const um = (u0 + u1) / 2, o = ouvs.find(q => q.a <= u0 + EPS && q.b >= u1 - EPS);
        const dedans = [p.axe === "h" ? um : vFace - s * 0.3, p.axe === "h" ? vFace - s * 0.3 : um];
        const c = cible(dedans[0], dedans[1], salle.id);
        const quad = (ya0, ya1, yb0, yb1, m) => {     // bottom at u0 / u1, top at u0 / u1
          if (yb1 - ya1 < EPS && yb0 - ya0 < EPS) return;
          Q(c.opaque, point3(p.axe, u0, ya0, vFace), point3(p.axe, u1, ya1, vFace), point3(p.axe, u1, yb1, vFace), point3(p.axe, u0, yb0, vFace), n, m); sorties.faces++;
        };
        if (!o) quad(0, 0, Hf, Hf, M0);
        else {
          if (o.y0 > EPS) quad(0, 0, Math.min(o.y0, Hf), Math.min(o.y0, Hf), M0);
          const t0 = Math.min(profilHaut(o, u0), Hf), t1 = Math.min(profilHaut(o, u1), Hf);
          quad(t0, t1, Hf, Hf, M0);
        }
      }
      // The face above the roof of a lower room, seen from outside: the taller neighbour's wall (its matter, aged).
      if (!salle.dehors && salle.H < p.haut - EPS) {
        const c = cible(p.axe === "h" ? milieu : p.c, p.axe === "h" ? p.c : milieu, salle.id), fm = assombri(facade, 0.75);
        Q(c.opaque, point3(p.axe, p.a, salle.H, vFace), point3(p.axe, p.b, salle.H, vFace), point3(p.axe, p.b, p.haut, vFace), point3(p.axe, p.a, p.haut, vFace), n, fm); sorties.faces++;
      }
    }
    // The top of the wall (a roof of the thickness).
    {
      const sal = cotes.find(c => c.salle)?.salle;
      if (sal) {
        const c = cible(p.axe === "h" ? milieu : p.c, p.axe === "h" ? p.c : milieu, sal.id), h = p.haut, e = p.e / 2;
        const A = point3(p.axe, p.a - e, h, p.c - e), Bq = point3(p.axe, p.b + e, h, p.c - e), C = point3(p.axe, p.b + e, h, p.c + e), D = point3(p.axe, p.a - e, h, p.c + e);
        Q(c.opaque, A, D, C, Bq, [0, 1, 0], TOIT);
      }
    }
    // The ends of the wall (where it is thicker or taller than its neighbour on the same line, the end shows): closed, outward, over the thickness.
    {
      const sal = cotes.find(c => c.salle)?.salle;
      if (sal) for (const [u, sg] of [[p.a - p.e / 2, -1], [p.b + p.e / 2, 1]]) {
        const c = cible(p.axe === "h" ? u : p.c, p.axe === "h" ? p.c : u, sal.id), v0 = p.c - p.e / 2, v1 = p.c + p.e / 2;
        Q(c.opaque, point3(p.axe, u, 0, v0), point3(p.axe, u, 0, v1), point3(p.axe, u, p.haut, v1), point3(p.axe, u, p.haut, v0), p.axe === "h" ? [sg, 0, 0] : [0, 0, sg], assombri(facade, 0.8));
      }
    }
    // ---- the openings: reveals, frames, glass
    for (const o of ouvs) {
      const sal = lieu.par.get(o.salle), c = cible(...(p.axe === "h" ? [(o.a + o.b) / 2, o.c - (o.nz || 0) * 0.3] : [o.c - (o.nx || 0) * 0.3, (o.a + o.b) / 2]), o.salle);
      const m = mat(sal.murMatiere), e2 = p.e / 2, v0 = p.c - e2, v1 = p.c + e2;
      const nodes = noeudsOuverture(o).sort((x, y) => x - y), top = u => Math.min(profilHaut(o, u), p.haut);
      // jambs
      for (const [u, ns] of [[o.a, 1], [o.b, -1]]) {
        const yt = top(u);
        const nn = p.axe === "h" ? [ns, 0, 0] : [0, 0, ns];
        Q(c.opaque, point3(p.axe, u, o.y0, v0), point3(p.axe, u, o.y0, v1), point3(p.axe, u, yt, v1), point3(p.axe, u, yt, v0), nn, m);
      }
      // soffit (the arch in its facets), sill
      for (let i = 0; i + 1 < nodes.length; i++) {
        const u0 = nodes[i], u1 = nodes[i + 1], y0 = top(u0), y1 = top(u1);
        const du = u1 - u0, dy = y1 - y0, ln = Math.hypot(du, dy) || 1, nu = dy / ln, ny = -du / ln;      // the facet's own normal, toward the opening
        Q(c.opaque, point3(p.axe, u0, y0, v0), point3(p.axe, u1, y1, v0), point3(p.axe, u1, y1, v1), point3(p.axe, u0, y0, v1), p.axe === "h" ? [nu, ny, 0] : [0, ny, nu], m);
      }
      if (o.y0 > EPS) Q(c.opaque, point3(p.axe, o.a, o.y0, v0), point3(p.axe, o.b, o.y0, v0), point3(p.axe, o.b, o.y0, v1), point3(p.axe, o.a, o.y0, v1), [0, 1, 0], o.genre === "claustra" ? m : MATIERES.PIERRE);
      // frames and glass
      if (o.type === "porte") {
        if (o.genre === "porte") {
          for (const sv of [v0 - 0.02, v1]) {
            const [a, b] = [o.a - 0.08, o.b - 0.0], vv0 = sv, vv1 = sv + 0.02;
            const bx = (ua, ub, ya, yb) => (p.axe === "h" ? B(c.opaque, ua, ya, vv0, ub, yb, vv1, BOIS_SOMBRE, "bas") : B(c.opaque, vv0, ya, ua, vv1, yb, ub, BOIS_SOMBRE, "bas"));
            bx(a, o.a, 0, o.y1 + 0.08); bx(o.b, o.b + 0.08, 0, o.y1 + 0.08); bx(o.a, o.b, o.y1, o.y1 + 0.08);
          }
        } else if (o.genre === "sas") {
          for (const k of [0.15, 0.5, 0.85]) {
            const vv = v0 + (v1 - v0) * k, bx = (ua, ub, ya, yb) => (p.axe === "h" ? B(c.opaque, ua, ya, vv - 0.015, ub, yb, vv + 0.015, ACIER, "bas") : B(c.opaque, vv - 0.015, ya, ua, vv + 0.015, yb, ub, ACIER, "bas"));
            bx(o.a, o.a + 0.05, 0, o.y1); bx(o.b - 0.05, o.b, 0, o.y1); bx(o.a, o.b, o.y1 - 0.05, o.y1);
          }
        }
      } else if (o.type === "fenetre") {
        const larg = o.b - o.a, haut = o.y1 - o.y0, vm = p.c;
        if (o.genre === "claustra") {
          const pas = 0.3;
          for (let u = o.a; u < o.b - 0.14; u += pas) {
            const ub = Math.min(u + 0.15, o.b);
            if (p.axe === "h") B(c.opaque, u, o.y0, v0 + 0.02, ub, o.y1, v1 - 0.02, mat("brique"), "bas"); else B(c.opaque, v0 + 0.02, o.y0, u, v1 - 0.02, o.y1, ub, mat("brique"), "bas");
          }
        } else if (!o.sansVerre) {
          const verre = p.axe === "h" ? [[o.a, o.y0, vm], [o.b, o.y0, vm], [o.b, o.y1, vm], [o.a, o.y1, vm]] : [[vm, o.y0, o.a], [vm, o.y0, o.b], [vm, o.y1, o.b], [vm, o.y1, o.a]];
          Q(c.verre, ...verre, p.axe === "h" ? [0, 0, 1] : [1, 0, 0], VERRE);
          Q(c.verre, ...verre, p.axe === "h" ? [0, 0, -1] : [-1, 0, 0], VERRE);
          const nm = Math.max(0, Math.ceil(larg / 1.5) - 1);
          for (let i = 1; i <= nm; i++) {
            const u = o.a + larg * i / (nm + 1);
            if (p.axe === "h") B(c.opaque, u - 0.025, o.y0, vm - 0.02, u + 0.025, o.y1, vm + 0.02, ACIER, ""); else B(c.opaque, vm - 0.02, o.y0, u - 0.025, vm + 0.02, o.y1, u + 0.025, ACIER, "");
          }
          if (haut > 3) { const y = o.y0 + haut / 2; if (p.axe === "h") B(c.opaque, o.a, y - 0.025, vm - 0.02, o.b, y + 0.025, vm + 0.02, ACIER, ""); else B(c.opaque, vm - 0.02, y - 0.025, o.a, vm + 0.02, y + 0.025, o.b, ACIER, ""); }
          for (const [ua, ub, ya, yb] of [[o.a, o.b, o.y0, o.y0 + 0.05], [o.a, o.b, o.y1 - 0.05, o.y1]]) {
            if (p.axe === "h") B(c.opaque, ua, ya, vm - 0.02, ub, yb, vm + 0.02, ACIER, ""); else B(c.opaque, vm - 0.02, ya, ua, vm + 0.02, yb, ub, ACIER, "");
          }
        }
        if (o.y0 > 0.02 && o.y0 < 2 && o.genre !== "claustra") {                   // the stone sill, a little proud on both sides
          for (const [va, vb] of [[v0 - 0.06, v0], [v1, v1 + 0.06]]) {
            if (p.axe === "h") B(c.opaque, o.a - 0.04, o.y0 - 0.05, va, o.b + 0.04, o.y0, vb, MATIERES.PIERRE, "bas"); else B(c.opaque, va, o.y0 - 0.05, o.a - 0.04, vb, o.y0, o.b + 0.04, MATIERES.PIERRE, "bas");
          }
        }
      }
    }
  }
  // ---- the steps between two pieces of one line whose faces are not in one plane (a thicker piece, then a thinner one): a quad closes the slit
  {
    const lignes = new Map();
    for (const p of derive.pieces) { const k = `${p.axe}:${p.c.toFixed(4)}`; if (!lignes.has(k)) lignes.set(k, []); lignes.get(k).push(p); }
    for (const ps of lignes.values()) for (const P of ps) for (const R of ps) {
      if (P === R || Math.abs(P.b - R.a) > EPS) continue;
      for (const s of [-1, 1]) {
        const vP = P.c + s * P.e / 2, vR = R.c + s * R.e / 2;
        if (Math.abs(vP - vR) < EPS) continue;
        const u = P.b, vv = P.c + s * (Math.max(P.e, R.e) / 2 + 0.4), salle = lieu.salleEn(...(P.axe === "h" ? [u, vv] : [vv, u]));
        if (!salle) continue;
        const H = Math.min(P.haut, R.haut, salle.dehors ? Infinity : salle.H), lo = Math.min(vP, vR), hi = Math.max(vP, vR);
        const n = P.axe === "h" ? [s * vP > s * vR ? 1 : -1, 0, 0] : [0, 0, s * vP > s * vR ? 1 : -1];
        const c = cible(...(P.axe === "h" ? [u, vv] : [vv, u]), salle.id);
        Q(c.opaque, point3(P.axe, u, 0, lo), point3(P.axe, u, 0, hi), point3(P.axe, u, H, hi), point3(P.axe, u, H, lo), n, salle.dehors ? assombri(mat("cloture"), 0.8) : mat(salle.murMatiere)); sorties.faces++;
      }
    }
  }
  // ---- the cloisons
  for (const k of derive.cloisons) {
    const mid = [(k.rect[0] + k.rect[2]) / 2, (k.rect[1] + k.rect[3]) / 2], s = lieu.salleEn(mid[0], mid[1]);
    if (!s) continue;
    const c = cible(mid[0], mid[1], s.id);
    B(c.opaque, k.rect[0], 0, k.rect[1], k.rect[2], s.H, k.rect[3], mat(s.murMatiere), "bas");
  }
  // ---- ceilings, roofs, skylights, the oculus
  for (const s of lieu.salles) {
    if (s.dehors || s.plafond.type === "ciel") continue;
    const H = s.H, trous = s.plafond.trous;
    for (const cel of s.cellules) {
      const c = cible((cel.x0 + cel.x1) / 2, (cel.z0 + cel.z1) / 2, s.id);
      const matPlaf = s.plafond.type === "caissons" ? assombri(MATIERES.CHENE, 0.9) : PLAFOND;
      for (const r of soustraireRects([cel.x0, cel.z0, cel.x1, cel.z1], trous)) {
        Q(c.opaque, [r[0], H, r[3]], [r[2], H, r[3]], [r[2], H, r[1]], [r[0], H, r[1]], [0, -1, 0], matPlaf);
        Q(c.opaque, [r[0], H, r[3]], [r[2], H, r[3]], [r[2], H, r[1]], [r[0], H, r[1]], [0, 1, 0], TOIT);
      }
      if (s.plafond.type === "poutrelles") {
        const long = s.x1 - s.x0 >= s.z1 - s.z0;                                   // beams across the short side
        const n = Math.max(1, Math.round((long ? s.x1 - s.x0 : s.z1 - s.z0) / 3.6));
        for (let i = 0; i < n; i++) {
          const u = (long ? s.x0 : s.z0) + ((long ? s.x1 - s.x0 : s.z1 - s.z0) * (i + 0.5)) / n;
          if (long) { if (u + 0.06 > cel.x0 && u - 0.06 < cel.x1) B(c.opaque, u - 0.06, H - 0.2, cel.z0, u + 0.06, H, cel.z1, BOIS_SOMBRE, "haut"); }
          else if (u + 0.06 > cel.z0 && u - 0.06 < cel.z1) B(c.opaque, cel.x0, H - 0.2, u - 0.06, cel.x1, H, u + 0.06, BOIS_SOMBRE, "haut");
        }
      } else if (s.plafond.type === "caissons") {
        const g = 1.5, ch = MATIERES.CHENE;
        for (let x = Math.ceil((cel.x0 - 1e-9) / g) * g; x <= cel.x1 + 1e-9; x += g) if (x > s.x0 + 0.1 && x < s.x1 - 0.1 && x > cel.x0 - 1e-9 && x < cel.x1) B(c.opaque, x - 0.03, H - 0.12, cel.z0, x + 0.03, H, cel.z1, ch, "haut");
        for (let z = Math.ceil((cel.z0 - 1e-9) / g) * g; z <= cel.z1 + 1e-9; z += g) if (z > s.z0 + 0.1 && z < s.z1 - 0.1 && z > cel.z0 - 1e-9 && z < cel.z1) B(c.opaque, cel.x0, H - 0.12, z - 0.03, cel.x1, H, z + 0.03, ch, "haut");
      }
    }
    // skylights: the glass lid 0.4 m above, its sides, its mullions
    for (const v of lieu.ouvertures.filter(o => o.type === "verriere" && o.salle === s.id && o.genre !== "oculus")) {
      const c = cible((v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2, s.id), h1 = H + 0.4;
      Q(c.verre, [v.x0, h1, v.z1], [v.x1, h1, v.z1], [v.x1, h1, v.z0], [v.x0, h1, v.z0], [0, 1, 0], VERRE);
      Q(c.verre, [v.x0, h1, v.z1], [v.x1, h1, v.z1], [v.x1, h1, v.z0], [v.x0, h1, v.z0], [0, -1, 0], VERRE);
      for (const [a, b, n] of [[[v.x0, v.z0], [v.x1, v.z0], [0, 0, -1]], [[v.x1, v.z1], [v.x0, v.z1], [0, 0, 1]], [[v.x0, v.z1], [v.x0, v.z0], [-1, 0, 0]], [[v.x1, v.z0], [v.x1, v.z1], [1, 0, 0]]])
        Q(c.verre, [a[0], H, a[1]], [b[0], H, b[1]], [b[0], h1, b[1]], [a[0], h1, a[1]], n, VERRE);
      const larg = Math.max(v.x1 - v.x0, v.z1 - v.z0), along = v.x1 - v.x0 >= v.z1 - v.z0, nm = Math.max(1, Math.round(larg / 1.5));
      for (let i = 0; i <= nm; i++) {
        const u = (along ? v.x0 : v.z0) + larg * i / nm;
        if (along) B(c.opaque, u - 0.03, h1 - 0.05, v.z0, u + 0.03, h1, v.z1, ACIER, ""); else B(c.opaque, v.x0, h1 - 0.05, u - 0.03, v.x1, h1, u + 0.03, ACIER, "");
      }
      for (const [x0, z0, x1, z1] of [[v.x0 - 0.05, v.z0 - 0.05, v.x1 + 0.05, v.z0], [v.x0 - 0.05, v.z1, v.x1 + 0.05, v.z1 + 0.05], [v.x0 - 0.05, v.z0, v.x0, v.z1], [v.x1, v.z0, v.x1 + 0.05, v.z1]]) B(c.opaque, x0, H, z0, x1, h1, z1, ACIER, "bas");
    }
    const oc = s.plafond.oculus;
    if (oc) {
      const c = cible(oc.x, oc.z, s.id), hp = 0.6;
      CYL(c.opaque, oc.x, oc.z, oc.r, H, H + hp, MATIERES_MUR["beton-banche"], 64, true, false);
      CYL(c.opaque, oc.x, oc.z, oc.r + 0.4, H, H + hp, assombri(MATIERES_MUR["beton-banche"], 0.8), 64, false, false);
      for (let i = 0; i < 48; i++) {
        const a = i / 48 * TAU, b = (i + 1) / 48 * TAU;
        Q(c.opaque, [oc.x + Math.cos(a) * oc.r, H + hp, oc.z + Math.sin(a) * oc.r], [oc.x + Math.cos(b) * oc.r, H + hp, oc.z + Math.sin(b) * oc.r],
          [oc.x + Math.cos(b) * (oc.r + 0.4), H + hp, oc.z + Math.sin(b) * (oc.r + 0.4)], [oc.x + Math.cos(a) * (oc.r + 0.4), H + hp, oc.z + Math.sin(a) * (oc.r + 0.4)], [0, 1, 0], TOIT);
      }
      sorties.oculus.push({ ...oc, salle: s.id, haut: H + hp, cellules: s.cellules.filter(q => Math.hypot(clamp(oc.x, q.x0, q.x1) - oc.x, clamp(oc.z, q.z0, q.z1) - oc.z) < oc.r + 0.5).map(q => q.id) });
    }
  }
  return sorties;
}

// ---------- The fixtures of the lamps (1.5): what is seen of a lamp ----------
const BRONZE = M([0.25, 0.17, 0.09], 0.4, KIND.METAL), NOIR = MATIERES.NOIR;
export function batirAppareils(lieu, lampes, ciblage) {
  const { cible } = ciblage;
  let n = 0;
  for (const l of lampes) {
    if (!l.appareil || l.appareil === "puits") continue;
    const s = lieu.par.get(l.salle), H = s.H, [x, y, z] = l.p, d = l.dir || [0, -1, 0];
    const c = cible(x, z, l.salle), ob = c.opaque;
    if (l.appareil === "rail") {
      const ref = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
      let u = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu * 0.045);
      const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]].map(v => v / 0.045 * 0.045);
      const ax = d.map(v => v * 0.09);
      const O = (cc, a, b, cz) => 0;
      void O;
      // the can, its lens, its stem to the track
      B(ob, x - 0.045, y - 0.045, z - 0.045, x + 0.045, y + 0.045, z + 0.045, NOIR, "");
      DISQUE(ob, [x + d[0] * 0.05, y + d[1] * 0.05, z + d[2] * 0.05], d, 0.034, lumiere(l.rgb || [1, 0.9, 0.8], 9));
      if (l.tige || H - y > 0.3) B(ob, x - 0.012, y + 0.04, z - 0.012, x + 0.012, H, z + 0.012, NOIR, "bas");
      void ax; void w;
    } else if (l.appareil === "encastre") {
      DISQUE(ob, [x, H - 0.004, z], [0, -1, 0], 0.11, NOIR, 20);
      DISQUE(ob, [x, H - 0.006, z], [0, -1, 0], 0.07, lumiere(l.rgb || [1, 0.9, 0.8], 7), 20);
    } else if (l.appareil === "suspension") {
      CYL(ob, x, z, 0.17, y + 0.02, y + 0.17, NOIR, 24, false, true);
      CYL(ob, x, z, 0.165, y + 0.02, y + 0.165, lumiere(l.rgb || [1, 0.8, 0.6], 1.6), 24, true, false);
      DISQUE(ob, [x, y + 0.06, z], [0, -1, 0], 0.07, lumiere(l.rgb || [1, 0.8, 0.6], 14), 16);
      B(ob, x - 0.004, y + 0.17, z - 0.004, x + 0.004, H, z + 0.004, NOIR, "bas");
    } else if (l.appareil === "applique") {
      // a small bronze plate on the wall and a glowing shade (the wall is behind the lamp, opposite its direction)
      const bx = x + (-d[0]) * 0.0, bz = z + (-d[2]) * 0.0;
      B(ob, bx - 0.05, y - 0.12, bz - 0.05, bx + 0.05, y + 0.12, bz + 0.05, BRONZE, "");
      DISQUE(ob, [x + d[0] * 0.06, y - 0.12, z + d[2] * 0.06], [0, -1, 0], 0.045, lumiere(l.rgb || [1, 0.8, 0.6], 5), 14);
    } else if (l.appareil === "lampadaire") {
      CYL(ob, x, z, 0.12, 0, 0.03, assombri(BRONZE, 0.7), 16, false, true);
      CYL(ob, x, z, 0.015, 0.03, y - 0.2, assombri(BRONZE, 0.7), 8, false, false);
      CYL(ob, x, z, 0.15, y - 0.25, y + 0.1, BRONZE, 20, false, true);
      CYL(ob, x, z, 0.145, y - 0.25, y + 0.095, lumiere(l.rgb || [1, 0.8, 0.6], 2.2), 20, true, false);
      DISQUE(ob, [x, y - 0.24, z], [0, -1, 0], 0.1, lumiere(l.rgb || [1, 0.8, 0.6], 8), 14);
    } else if (l.appareil === "table") {
      CYL(ob, x, z, 0.1, y - 0.25, y - 0.24, BRONZE, 12, false, true);
      CYL(ob, x, z, 0.01, y - 0.24, y - 0.1, BRONZE, 6, false, false);
      CYL(ob, x, z, 0.1, y - 0.12, y + 0.06, lumiere(l.rgb || [1, 0.8, 0.6], 1.4), 14, false, true);
    } else if (l.appareil === "bras") {
      B(ob, x - 0.015, y - 0.015, z - 0.015, x + 0.015, y + 0.015, z + 0.015, BRONZE, "");
      DISQUE(ob, [x + d[0] * 0.04, y + d[1] * 0.04, z + d[2] * 0.04], d, 0.045, lumiere(l.rgb || [1, 0.8, 0.6], 6), 14);
    } else if (l.appareil === "inactinique") {
      B(ob, x - 0.06, y - 0.15, z - 0.12, x + 0.06, y + 0.15, z + 0.12, NOIR, "");
      DISQUE(ob, [x + d[0] * 0.07, y, z + d[2] * 0.07], d, 0.1, lumiere(l.rgb || [1, 0.2, 0.15], 6), 14);
    }
    n++;
  }
  return n;
}

// ---------- The floors' baked dark (C10): R contact, G sky visible, B wear ----------
const rayonRect = (ox, oz, dx, dz, r) => {                      // distance to the first side of rectangle r crossed by the ray, or Infinity
  let t0 = 0, t1 = Infinity;
  if (Math.abs(dx) < 1e-9) { if (ox < r[0] || ox > r[2]) return Infinity; }
  else { let ta = (r[0] - ox) / dx, tb = (r[2] - ox) / dx; if (ta > tb) { const t = ta; ta = tb; tb = t; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; }
  if (Math.abs(dz) < 1e-9) { if (oz < r[1] || oz > r[3]) return Infinity; }
  else { let ta = (r[1] - oz) / dz, tb = (r[3] - oz) / dz; if (ta > tb) { const t = ta; ta = tb; tb = t; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; }
  return t0 > t1 || t0 <= 0 ? Infinity : t0;
};
const distRect = (x, z, r) => { const dx = Math.max(r[0] - x, 0, x - r[2]), dz = Math.max(r[1] - z, 0, z - r[3]); return Math.sqrt(dx * dx + dz * dz); };

/** The baked dark of every cell: Map(cell id -> { w, h, px: Uint8Array RGB }), 8 texels a metre. `obstacles`: [{ salle, type, cx, cz, hx, hz, k }]. */
export function cuireSols(lieu, bat, obstacles = []) {
  const pas = 8, derive = bat.DERIVE, sortie = new Map();      // 8 texels a metre (the dark, the sky and the wear are smooth; the conception asked 12, which cost 0.6 s to bake)
  const murs = derive.pieces.map(p => ({ ...p, rect: p.axe === "h" ? [p.a - p.e / 2, p.c - p.e / 2, p.b + p.e / 2, p.c + p.e / 2] : [p.c - p.e / 2, p.a - p.e / 2, p.c + p.e / 2, p.b + p.e / 2] }));
  const rects = [...murs.map(m => ({ r: m.rect, h: m.haut })), ...derive.cloisons.map(k => ({ r: k.rect, h: 2.5 }))];
  const trousPorte = lieu.ouvertures.filter(o => o.type === "porte");
  const AZ = 12;
  const dirs = Array.from({ length: AZ }, (_, i) => [Math.cos(i / AZ * TAU), Math.sin(i / AZ * TAU)]);
  for (const s of lieu.salles) {
    // the paths from door to door of the room (the wear)
    const ps = trousPorte.filter(o => o.salle === s.id || o.vers === s.id).map(o => (o.axe === "h" ? [(o.a + o.b) / 2, o.c] : [o.c, (o.a + o.b) / 2]));
    const chemins = [];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) chemins.push([ps[i], ps[j]]);
    const centre = [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];
    if (ps.length === 1) chemins.push([ps[0], centre]);
    const voisins = rects.filter(q => q.r[2] > s.x0 - 40 && q.r[0] < s.x1 + 40 && q.r[3] > s.z0 - 40 && q.r[1] < s.z1 + 40);
    const propres = rects.filter(q => q.r[2] > s.x0 - 0.5 && q.r[0] < s.x1 + 0.5 && q.r[3] > s.z0 - 0.5 && q.r[1] < s.z1 + 0.5);
    const obs = obstacles.filter(o => !o.salle || o.salle === s.id);
    // The sky left over the walls, at two points a metre (the lattice is read with interpolation): twelve directions, the first wall of each.
    const PAS_CIEL = 0.5, memo = new Map();
    const noeud = (i, j) => {
      const k = i * 100003 + j;
      if (!memo.has(k)) {
        const x = i * PAS_CIEL, z = j * PAS_CIEL;
        let v = 0;
        for (const [dx, dz] of dirs) {
          let dmin = Infinity, hm = 0;
          for (const q of voisins) { const t = rayonRect(x, z, dx, dz, q.r); if (t < dmin) { dmin = t; hm = q.h; } }
          v += Number.isFinite(dmin) ? Math.cos(Math.atan2(hm, Math.max(dmin, 0.05))) ** 2 : 1;
        }
        memo.set(k, v / AZ);
      }
      return memo.get(k);
    };
    const cielEn = (x, z) => {
      const u = x / PAS_CIEL, v = z / PAS_CIEL, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      return (noeud(i, j) * (1 - fu) + noeud(i + 1, j) * fu) * (1 - fv) + (noeud(i, j + 1) * (1 - fu) + noeud(i + 1, j + 1) * fu) * fv;
    };
    for (const cel of s.cellules) {
      const w = Math.max(4, Math.round((cel.x1 - cel.x0) * pas)), h = Math.max(4, Math.round((cel.z1 - cel.z0) * pas));
      const px = new Uint8Array(w * h * 3);
      // what reaches this cell: a wall within 2 m, an object within 1.5 m, a path within 2.1 m (beyond, their dark or wear is under 1/500)
      const proche = (r, m) => Math.hypot(Math.max(r[0] - m - cel.x1, 0, cel.x0 - m - r[2]), Math.max(r[1] - m - cel.z1, 0, cel.z0 - m - r[3])) === 0;
      const mursIci = propres.filter(q => proche(q.r, 2)), obsIci = obs.filter(o => proche([o.cx - o.hx, o.cz - o.hz, o.cx + o.hx, o.cz + o.hz], 1.5));
      const cheminsIci = chemins.filter(([a, b]) => proche([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], 2.1));
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = cel.x0 + (i + 0.5) / w * (cel.x1 - cel.x0), z = cel.z0 + (j + 0.5) / h * (cel.z1 - cel.z0);
        let ao = 1;
        for (const q of mursIci) ao *= 1 - 0.5 * Math.exp(-distRect(x, z, q.r) * 3.4);
        for (const o of obsIci) {
          let d;
          if (o.type === "rond") d = Math.sqrt((x - o.cx) * (x - o.cx) + (z - o.cz) * (z - o.cz)) - o.hx;
          else { const qx = Math.abs(x - o.cx) - o.hx, qz = Math.abs(z - o.cz) - o.hz; { const ax = Math.max(qx, 0), az = Math.max(qz, 0); d = Math.sqrt(ax * ax + az * az) + Math.min(Math.max(qx, qz), 0); } }
          ao *= d <= 0 ? 1 - o.k : 1 - o.k * Math.exp(-d * 5.2) * (1 - Math.exp(-0.6 / (d + 0.05)) * 0.15);
        }
        // the sky seen from a point of an open-air space: the walls' heights at the first edge of sixteen... twelve directions
        const ciel = s.dehors ? cielEn(x, z) : 0.5;
        let usure = 0;
        for (const [a, b] of cheminsIci) {
          const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
          const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d2 = ex * ex + ez * ez;
          usure = Math.max(usure, Math.exp(-d2 / (2 * 0.7 * 0.7)));
        }
        const k = (j * w + i) * 3;
        px[k] = Math.round(clamp(ao, 0, 1) * 255); px[k + 1] = Math.round(clamp(ciel, 0, 1) * 255); px[k + 2] = Math.round(clamp(usure, 0, 1) * 255);
      }
      sortie.set(cel.id, { w, h, px });
    }
  }
  return sortie;
}
function aire(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; }
