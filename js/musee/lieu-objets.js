// The objects of the place (tiers 1 and 2): what stands in the rooms of ANY plan, drawn from what the plan says of it and from nothing
// else (D170 (d) 210). Each genre of the plan (a bench, a shelf, a lectern, a cathode-ray tube, a pump, a bare cherry tree, the model
// on its table...) has one line of the catalogue below: a simple, well-proportioned form, at the dimensions and the heading of the
// plan, standing on the floor of its room (or on the piece of furniture that carries it), against its wall for what hangs on one;
// its matter (a role name of the materials' research, which the shader turns into a calculation today and a scan tomorrow), its own
// lights (a screen, a tube) and its footprint on the floor. No object knows a room by name: the room, its floor and its walls come
// from the plan (ctx.batiment), the cell it writes in from the `cible` of the walls' module (lieu-salles.js), which this module never
// reads. Pure: no DOM and no GL (the text of a sign is a list of lines, drawn into a canvas later by enseignes.js; the only canvases
// made here are the screen of Frame and the painted board of the workshop, through enseignes.js).
// Units are metres, x to the east, z to the south, y up. A vertex is twelve floats, see lieu-formes.js.
import { KIND, M, lumiere, B, O, CYL, DISQUE } from "./lieu-formes.js?v=20261103-r1";
import { ecranCanvas, outilsCanvas, texteInscription, titreDeSalle } from "./enseignes.js?v=20261103-r1";
import { enDeux } from "./geometrie.js?v=20261103-r1";
import { bacsDe, reperePc } from "./poses.js?v=20261103-r1";
import { tx as mot } from "./textes.js?v=20261103-r1";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r6 = v => Math.round(v * 1e6) / 1e6;

// ---------- Matter: a role of the materials' research (materiaux-choisis.json) and its stand-in calculation ----------
const mat = (role, c, r, k, e = 0) => ({ ...M(c, r, k, e), role });
export const MATIERES_OBJETS = Object.freeze({
  LAQUE: mat("laque.noire", [0.012, 0.011, 0.014], 0.26, KIND.LAQUE), NOIR: mat("laque.noire", [0.016, 0.015, 0.018], 0.42, KIND.LAQUE),
  NOIR_MAT: mat("laque.noir-mat", [0.02, 0.019, 0.022], 0.75, KIND.LAQUE), BUREAU: mat("laque.bureau", [0.018, 0.017, 0.02], 0.35, KIND.LAQUE),
  BOIS_SOMBRE: mat("bois.sombre", [0.032, 0.021, 0.015], 0.55, KIND.BOIS), NOYER: mat("bois.sombre", [0.05, 0.029, 0.019], 0.55, KIND.BOIS),
  CHENE: mat("bois.chene-rayons", [0.11, 0.07, 0.042], 0.5, KIND.BOIS), BOIS_CLAIR: mat("bois.chene-rayons", [0.2, 0.14, 0.085], 0.6, KIND.BOIS),
  BOIS_PINCE: mat("bois.chene-rayons", [0.3, 0.2, 0.12], 0.7, KIND.BOIS),
  LAITON: mat("metal.laiton", [0.6, 0.43, 0.2], 0.34, KIND.METAL), BRONZE: mat("metal.bronze", [0.3, 0.19, 0.09], 0.4, KIND.METAL),
  FONTE: mat("metal.fonte", [0.17, 0.17, 0.18], 0.6, KIND.METAL), ACIER: mat("metal.acier-brosse", [0.42, 0.42, 0.44], 0.32, KIND.METAL),
  ACIER_NOIR: mat("metal.acier-noir", [0.1, 0.1, 0.11], 0.45, KIND.METAL), FER: mat("metal.fonte", [0.14, 0.14, 0.15], 0.55, KIND.METAL),
  TISSU: mat("tissu.laine-fine", [0.022, 0.02, 0.026], 1, KIND.TISSU), TISSU_GRIS: mat("tissu.laine-fine", [0.12, 0.12, 0.13], 1, KIND.TISSU),
  COCO: mat("tissu.laine-fine", [0.1, 0.07, 0.04], 1, KIND.TISSU), VELOURS: mat("tissu.laine-fine", [0.006, 0.006, 0.008], 1, KIND.TISSU),
  PARAPLUIE: mat("tissu.laine-fine", [0.008, 0.008, 0.01], 0.8, KIND.TISSU),
  PAPIER: mat("papier.page", [0.78, 0.76, 0.72], 0.85, KIND.PAPIER), CARTON: mat("papier.carton", [0.6, 0.58, 0.55], 0.85, KIND.PAPIER),
  EAU: mat("liquide.eau", [0.01, 0.012, 0.014], 0.03, KIND.LAQUE),
  CUIR: mat("cuir.livre", [0.012, 0.011, 0.012], 0.55, KIND.LAQUE), BAC: mat("metal.acier-brosse", [0.42, 0.41, 0.4], 0.3, KIND.LAQUE),
  ECORCE: mat("ecorce.arbre", [0.045, 0.036, 0.03], 0.95, KIND.ECORCE), MOUSSE: mat("sol.terre-mousse", [0.02, 0.04, 0.015], 0.95, KIND.TERRE),
  PIERRE: mat("mur.pierre-passage", [0.1, 0.095, 0.09], 0.7, KIND.PIERRE), PIERRE_CLAIRE: mat("mur.pierre-passage", [0.2, 0.19, 0.17], 0.45, KIND.PIERRE),
  BETON: mat("mur.beton-banche", [0.12, 0.12, 0.125], 0.75, KIND.BETON), BRIQUE: mat("mur.brique-ajouree", [0.13, 0.05, 0.035], 0.7, KIND.BRIQUE),
  ZINC: mat("metal.acier-brosse", [0.3, 0.32, 0.34], 0.45, KIND.METAL), PORCELAINE: mat("laque.porcelaine", [0.6, 0.58, 0.54], 0.3, KIND.LAQUE),
  CAOUTCHOUC: mat("caoutchouc.tuyau", [0.012, 0.03, 0.014], 0.7, KIND.LAQUE), ACIER_VERT: mat("metal.acier-noir", [0.05, 0.07, 0.06], 0.5, KIND.METAL),
  BRIQUE_CLAIRE: mat("mur.brique-ajouree", [0.21, 0.095, 0.065], 0.7, KIND.BRIQUE), JOINT: mat("mur.brique-ajouree", [0.05, 0.025, 0.02], 0.9, KIND.BRIQUE),
});
const X = MATIERES_OBJETS;
const HORIZON_BLEU = [0.35, 0.22, 0.2];   // the sky's horizon at the blue hour (eclairage.js ETAT_CIEL): the strip of day under the street door
const COUV = M([0.16, 0.03, 0.12], 0.6, KIND.TISSU), PAGES = M([0.78, 0.74, 0.68], 0.85, KIND.PAPIER);

// ---------- Small vector algebra ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norme = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rng = graine => { let s = (graine >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const graineDe = (x, z) => (Math.round(x * 100) * 73856093) ^ (Math.round(z * 100) * 19349663);

// ---------- Triangles whose normal is the triangle's, exactly (the objects have slopes, the shared forms have right angles) ----------
/** One triangle a, b, c, turned toward `hint` (the side that must be seen), with its own unit normal. */
function tri(out, a, b, c, hint, m) {
  let n = cross(sub(b, a), sub(c, a)); const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-12) return;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (dot(n, hint) < 0) { const t = b; b = c; c = t; n = [-n[0], -n[1], -n[2]]; }
  for (const p of [a, b, c]) out.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
}
/** A flat quad (two triangles) turned toward `hint`. */
const qh = (out, a, b, c, d, hint, m) => { tri(out, a, b, c, hint, m); tri(out, a, c, d, hint, m); };
/** A quad whose light runs from e0 at its a-b edge to e1 at its c-d edge (a vignetted screen, a picture-lit board). */
function qe(out, a, b, c, d, hint, m, e0, e1) {
  const n0 = cross(sub(b, a), sub(c, a)), flip = dot(n0, hint) < 0, n = norme(flip ? mul(n0, -1) : n0);
  const v = flip ? [[a, e0], [c, e1], [b, e0], [a, e0], [d, e1], [c, e1]] : [[a, e0], [b, e0], [c, e1], [a, e0], [c, e1], [d, e1]];
  for (const [p, e] of v) out.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r, e, m.k);
}
/** A tube from p0 (radius r0) to p1 (radius r1): planar quads with their true normals; `bouts` = "a", "b" or "ab" for the end discs. */
function tube(out, p0, p1, r0, r1, m, seg = 8, bouts = "") {
  const a = norme(sub(p1, p0)), ref = Math.abs(a[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const u = norme(cross(a, ref)), w = cross(a, u);
  const at = (p, r, t) => [p[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, p[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, p[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r];
  for (let i = 0; i < seg; i++) {
    const s = i / seg * TAU, e = (i + 1) / seg * TAU, mm = (s + e) / 2, dir = add(mul(u, Math.cos(mm)), mul(w, Math.sin(mm)));
    qh(out, at(p0, r0, s), at(p0, r0, e), at(p1, r1, e), at(p1, r1, s), dir, m);
    if (bouts.includes("a")) tri(out, p0, at(p0, r0, e), at(p0, r0, s), mul(a, -1), m);
    if (bouts.includes("b")) tri(out, p1, at(p1, r1, s), at(p1, r1, e), a, m);
  }
}
/** A rectangular beam from a to b, half-widths hw (across) and hd; `haut` says which way is up for its cross-section. */
function poutre(out, a, b, hw, hd, m, haut = [0, 1, 0]) {
  const d = norme(sub(b, a)), ref = Math.abs(dot(d, haut)) > 0.95 ? [1, 0, 0] : haut;
  const s1 = norme(cross(d, ref)), s2 = cross(d, s1);
  O(out, mul(add(a, b), 0.5), mul(s1, hw), mul(sub(b, a), 0.5), mul(s2, hd), m);
}
/** A convex polygon [[x, y, z], ...] filled, turned toward `hint`. */
function remplir(out, pts, hint, m) { for (let i = 1; i + 1 < pts.length; i++) tri(out, pts[0], pts[i], pts[i + 1], hint, m); }
const ligne = (out, a, b, col, k) => out.push(a[0], a[1], a[2], col[0], col[1], col[2], k, b[0], b[1], b[2], col[0], col[1], col[2], k);
function cercleLignes(out, cx, y, cz, r, col, k, seg = 64) {
  for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU; ligne(out, [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, y, cz + Math.sin(b) * r], col, k); }
}
const nomFace = (x, z) => (x > 0.5 ? "x1" : x < -0.5 ? "x0" : z > 0.5 ? "z1" : "z0");

// ---------- Walls: what an object leans on, found in the plan's pieces of wall (and its cloisons), never in a room's name ----------
/**
 * The wall behind a point (bx, bz) that looks toward `F` (a unit cardinal [fx, fz]): the face whose outward normal is F, nearest to the
 * point, once `gap` (the point's signed distance in front of the face) is within [bas, haut]. { gap, face (its coordinate), piece } or null.
 * `linteaux`: the door's thickness counts too (a sign hung above a door).
 */
function murDerriere(env, bx, bz, F, bas = -0.3, haut = 0.5, linteaux = false) {
  let best = null;
  for (const p of linteaux ? env.piecesEtLinteaux : env.pieces) {
    const h = p.axe === "h";
    if (h !== (F[1] !== 0)) continue;                         // a wall seen from the front runs across the heading
    const along = h ? bx : bz, across = h ? bz : bx, s = h ? F[1] : F[0];
    if (along < p.a - 0.05 || along > p.b + 0.05) continue;
    const face = p.c + s * p.e / 2, gap = (across - face) * s;
    if (gap < bas || gap > haut) continue;
    if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { gap, face, piece: p };
  }
  return best;
}
const CARDINAUX = { nord: [0, -1], sud: [0, 1], est: [1, 0], ouest: [-1, 0] };
/** A heading given by the plan (a word, a vector [x, z] or an angle in the arrivals' sense: 0 looks north, pi / 2 west) as a unit vector. */
function capDuPlan(cap) {
  if (cap === undefined || cap === null) return null;
  if (typeof cap === "string") return CARDINAUX[cap.toLowerCase()] || null;
  if (Array.isArray(cap) && cap.length >= 2) { const l = Math.hypot(cap[0], cap[1]); return l ? [cap[0] / l, cap[1] / l] : null; }
  if (typeof cap === "number" && Number.isFinite(cap)) return [-Math.sin(cap), -Math.cos(cap)];
  return null;
}
const plusProche = (cands, v) => cands.reduce((m, c) => (c[0] * v[0] + c[1] * v[1] > m[0] * v[0] + m[1] * v[1] ? c : m), cands[0]);

/**
 * The frame of an object: its heading F (back to the wall within 0.5 m, else toward what it should look at, else toward the room's
 * middle), its length L along the right R and its depth D along F; for what hangs on a wall (`mural`), the centre is moved so that the
 * back lies 5 mm off the wall's face. Always one of four headings: the footprint is the plan's box, turned or not.
 */
function orienter(env, o, spec) {
  const long = !spec.libre && Math.abs(o.w - o.d) > 0.15 * Math.max(o.w, o.d);
  // a long thing runs along its wall (its heading is across it); what leans (a ladder) is deep: its heading is along its long side
  const cands = long ? ((o.w >= o.d) !== !!spec.profond ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) : [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const dims = F => (F[1] !== 0 ? { L: o.w, D: o.d } : { L: o.d, D: o.w });
  const s = env.salles.get(o.salle), centre = s ? [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2] : [o.x, o.z];
  const essai = c => { const { D } = dims(c); return murDerriere(env, o.x - c[0] * D / 2, o.z - c[1] * D / 2, c, spec.mural ? -0.3 : -0.2, spec.mural ? 0.6 : 0.5, !!spec.linteaux); };
  let F = null;
  const demande = capDuPlan(o.cap);
  if (demande) F = plusProche(cands, demande);
  if (!F && spec.regarde) { const cible = spec.regarde(env, o); if (cible) F = plusProche(cands, [cible[0] - o.x, cible[1] - o.z]); }
  if (!F) {
    let meilleur = Infinity;
    for (const c of cands) { const m = essai(c); if (m && Math.abs(m.gap) < meilleur - 1e-9) { meilleur = Math.abs(m.gap); F = c; } }
  }
  if (!F) F = plusProche(cands, [centre[0] - o.x, centre[1] - o.z]);
  const { L, D } = dims(F), mur = essai(F);
  let cx = o.x, cz = o.z;
  if (mur && (spec.mural || mur.gap < 0)) {       // hangs on the wall (or has been drawn into it): the back 5 mm off the face
    const decale = 0.005 - mur.gap;
    cx += F[0] * decale; cz += F[1] * decale;
  }
  return { F, R: [F[1], -F[0]], L, D, cx, cz, mur };
}

// ---------- The graphic helper of one object: its local frame (u to the right of a viewer facing it, v toward F, y up) ----------
class Graphe {
  constructor(env, o, fr) {
    this.env = env; this.o = o; Object.assign(this, fr); this.depart = new Map(); this.touche = [];
    if (fr.dos) { this.cx -= fr.F[0] * fr.D / 2; this.cz -= fr.F[1] * fr.D / 2; }          // origin on the back plane (works on a wall)
    this.at(0, 0);
  }
  /** Writes from now on in the cell of the local point (u, v). */
  at(u = 0, v = 0) { const [x, , z] = this.P(u, 0, v); return this.cell(x, z); }
  /** ... of the world point (x, z). */
  cell(x, z) {
    const t = this.env.cible(x, z, this.o.salle);
    this.cur = t;
    for (const a of [t.opaque, t.verre]) if (!this.depart.has(a)) this.depart.set(a, a.length);
    if (!this.touche.includes(t.cellule)) this.touche.push(t.cellule);
    return this;
  }
  get out() { return this.cur.opaque; }
  P(u, y, v) { return [this.cx + this.R[0] * u + this.F[0] * v, y, this.cz + this.R[1] * u + this.F[1] * v]; }
  /** A local direction as a world direction. */
  V(du, dy, dv) { return [this.R[0] * du + this.F[0] * dv, dy, this.R[1] * du + this.F[1] * dv]; }
  /** The world faces of a box named in local terms: dos (back), face (front), g (left), d (right), bas, haut. */
  sans(texte) {
    const loc = { dos: [-this.F[0], -this.F[1]], face: this.F, g: [-this.R[0], -this.R[1]], d: this.R };
    return texte.split(/[ ,]+/).filter(Boolean).map(t => (loc[t] ? nomFace(...loc[t]) : t)).join(" ");
  }
  /** An axis-aligned box given in local terms. */
  b(u0, u1, y0, y1, v0, v1, m, sans = "bas") {
    const a = this.P(u0, y0, v0), c = this.P(u1, y1, v1);
    B(this.out, Math.min(a[0], c[0]), y0, Math.min(a[2], c[2]), Math.max(a[0], c[0]), y1, Math.max(a[2], c[2]), m, this.sans(sans));
  }
  /** A quad given in local terms [u, y, v] x 4, turned toward the local direction `hint`; `dest`: "opaque" or "verre". */
  q(a, b, c, d, hint, m, dest = "opaque") { qh(this.cur[dest], this.P(...a), this.P(...b), this.P(...c), this.P(...d), this.V(...hint), m); }
  /** A quad lit from e0 (a-b) to e1 (c-d). */
  qe(a, b, c, d, hint, m, e0, e1) { qe(this.out, this.P(...a), this.P(...b), this.P(...c), this.P(...d), this.V(...hint), m, e0, e1); }
  tube(a, b, r0, r1, m, seg = 8, bouts = "") { tube(this.out, this.P(...a), this.P(...b), r0, r1, m, seg, bouts); }
  /** A beam between two local points, with half-widths hw (to the right) and hd. */
  poutre(a, b, hw, hd, m) { poutre(this.out, this.P(...a), this.P(...b), hw, hd, m, [0, 1, 0]); }
  cyl(u, v, r, y0, y1, m, seg = 16, dedans = false, chapeau = true) { const p = this.P(u, 0, v); CYL(this.out, p[0], p[2], r, y0, y1, m, seg, dedans, chapeau); }
  disque(u, y, v, hint, r, m, seg = 16) { DISQUE(this.out, this.P(u, y, v), norme(this.V(...hint)), r, m, seg); }
  ligne(a, b, col, k) { ligne(this.env.lignes, this.P(...a), this.P(...b), col, k); }
  point(u, y, v, col, a, taille) { this.env.points.push(...this.P(u, y, v), col[0], col[1], col[2], a, taille); }
  /** A sign at the local point (u, y, v), facing F, reading to the right. */
  signe(lines, u, y, v, h, col, k, plus = {}) {
    this.env.signes.push({ lines, center: this.P(u, y, v), right: [this.R[0], 0, this.R[1]], h, col, k, salle: this.o.salle, ...plus });
  }
  get hs() { return this.env.hauteurDe(this.o.salle); }
}

const dessusDe = (env, x, z) => {
  let top = 0;
  for (const [nom, r] of Object.entries(env.meubles)) if (x >= r[0] - 1e-6 && x <= r[2] + 1e-6 && z >= r[1] - 1e-6 && z <= r[3] + 1e-6) top = Math.max(top, env.hauteurMeuble(nom));
  return top;
};

// ======================================================================================================================================
// The catalogue: one entry per genre. dessin(g, o) draws in the frame of the object. Flags: mural (hangs on a wall, back 5 mm off its
// face), dos (the local origin is the back plane), libre (any of four headings), linteaux (may hang over a door), regarde(env, o) -> [x, z]
// to look at, sol (how much its foot darkens the floor, 0..1), bloque (stops the walk when the plan says so), nonBloquant, lotA (the
// lamps' fittings are drawn with the lamp by the walls' module), ref (the frame of a piece of furniture it belongs to).
// ======================================================================================================================================
const CAT = {};

// ---------- Decor ----------
CAT.porte = {
  mural: true, dos: true,
  dessin(g, o) {
    // The street door: vertical boards, a frame, three iron straps, no handle, a strip of day under it (the hour's colour).
    const { L, D } = g, h = o.h, n = 9, bw = L / n;
    for (let i = 0; i < n; i++) {
      const e = D * (0.62 + 0.1 * ((i * 7) % 3) / 2);
      g.b(-L / 2 + i * bw + 0.0015, -L / 2 + (i + 1) * bw - 0.0015, 0.02, h - 0.05, 0, e, X.BOIS_SOMBRE, "bas,dos");
    }
    g.b(-L / 2, -L / 2 + 0.07, 0, h, 0, D * 0.85, X.BOIS_SOMBRE, "bas,dos"); g.b(L / 2 - 0.07, L / 2, 0, h, 0, D * 0.85, X.BOIS_SOMBRE, "bas,dos");
    g.b(-L / 2, L / 2, h - 0.08, h, 0, D * 0.85, X.BOIS_SOMBRE, "bas,dos");
    for (const y of [0.3, h / 2, h - 0.35]) g.b(-L / 2 + 0.07, L / 2 - 0.07, y - 0.06, y + 0.06, D * 0.62, D * 0.62 + 0.012, X.ACIER_NOIR, "bas,dos");
    if (g.env.detail > 1) for (const y of [0.3, h - 0.35]) for (const u of [-L / 2 + 0.14, L / 2 - 0.14]) g.b(u - 0.03, u + 0.03, y - 0.045, y + 0.045, D * 0.62, D * 0.62 + 0.02, X.ACIER_NOIR, "bas,dos");
    g.q([-L / 2 + 0.07, 0.002, 0.02], [L / 2 - 0.07, 0.002, 0.02], [L / 2 - 0.07, 0.02, 0.02], [-L / 2 + 0.07, 0.02, 0.02], [0, 0, 1], lumiere(g.env.horizon, 1.4));
  },
};
CAT["porte-parapluie"] = {
  libre: true, sol: 0.3,
  dessin(g, o) {
    const r = Math.min(o.w, o.d) / 2, hc = Math.min(o.h * 0.86, 0.6);
    g.cyl(0, 0, r, 0, hc, X.FONTE, 16, false, false); g.cyl(0, 0, r - 0.014, 0.02, hc, X.FONTE, 16, true, false);
    for (let i = 0; i < 16; i++) {                                         // the rim
      const a = i / 16 * TAU, b = (i + 1) / 16 * TAU, P = (t, rr) => g.P(Math.cos(t) * rr, hc, Math.sin(t) * rr);
      qh(g.out, P(a, r - 0.014), P(b, r - 0.014), P(b, r), P(a, r), [0, 1, 0], X.FONTE);
    }
    g.disque(0, 0.02, 0, [0, 1, 0], r - 0.014, X.FONTE, 16);
    tube(g.out, g.P(r * 0.15, 0.05, r * 0.1), g.P(r * 0.55, o.h * 1.1, r * 0.3), 0.032, 0.004, X.PARAPLUIE, 8, "b");     // the folded umbrella, leaning
  },
};
CAT.seuil = {
  dessin(g, o) {
    // A worn stone sill: a grid of 8 x 2 whose middle is hollowed by 1.2 cm (the only old wear of the building).
    const { L, D } = g, nu = 8, nv = 2, h = o.h, creux = 0.012;
    const y = (u, v) => h - creux * (1 - (2 * u / L) ** 2) * (1 - (2 * v / D) ** 2);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u0 = -L / 2 + i * L / nu, u1 = u0 + L / nu, v0 = -D / 2 + j * D / nv, v1 = v0 + D / nv;
      qh(g.out, g.P(u0, y(u0, v0), v0), g.P(u1, y(u1, v0), v0), g.P(u1, y(u1, v1), v1), g.P(u0, y(u0, v1), v1), [0, 1, 0], X.PIERRE_CLAIRE);
    }
    g.b(-L / 2, L / 2, 0.003, h, -D / 2, D / 2, X.PIERRE_CLAIRE, "bas,haut");
  },
};
CAT.inscription = {
  mural: true, dos: true, linteaux: true, sansTriangles: true,
  dessin(g, o) {
    // Engraved in the wall and passed with lime: the text a little lighter than the wall, a hairline of shadow under its edge.
    const T = texteInscription(g.env.polices, g.env.salles.get(o.salle), o.rang, o.h, o.texte, o.lettres_cm);
    const long = Math.max(o.w, o.d), plus = { maxW: long * 0.96, haut: !o.texte && o.h >= 1.5 }, hs = T.hauteur || o.h * 0.9, centre = o.yTexte + Math.max(o.h, hs) / 2;
    g.signe(T.lignes, 0.004, centre - 0.005, 0.004, hs, [0.01, 0.009, 0.008], 0.8, plus);
    g.signe(T.lignes, 0, centre, 0.006, hs, T.couleur, T.k, plus);
  },
};
CAT.plaque = {
  mural: true, dos: true,
  dessin(g, o) {
    // The museum in brass: its walls as engraved lines, seen as a visitor in front of the plate sees them (straight ahead is up), and a
    // point of light where the visitor stands.
    const { L } = g, h = o.h, pad = 0.09, ep = 0.02;
    g.b(-L / 2, L / 2, 1.05, 1.05 + h, 0, ep, X.LAITON, "bas,dos");
    const murs = g.env.pieces.filter(p => !p.cloison), pX = murs.flatMap(p => (p.axe === "h" ? [p.a, p.b] : [p.c])), pZ = murs.flatMap(p => (p.axe === "h" ? [p.c] : [p.a, p.b]));
    const x0 = Math.min(...pX), x1 = Math.max(...pX), z0 = Math.min(...pZ), z1 = Math.max(...pZ), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const proj = (x, z) => [(x - mx) * g.R[0] + (z - mz) * g.R[1], -((x - mx) * g.F[0] + (z - mz) * g.F[1])];
    const coins = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => proj(x, z));
    const eu = Math.max(...coins.map(c => Math.abs(c[0]))), ev = Math.max(...coins.map(c => Math.abs(c[1])));
    const s = Math.min((L / 2 - pad) / eu, (h / 2 - pad) / ev), y = 1.05 + h / 2;
    const A = (x, z) => { const [u, w] = proj(x, z); return [u * s, y + w * s, ep + 0.002]; };
    for (const p of murs) g.ligne(p.axe === "h" ? A(p.a, p.c) : A(p.c, p.a), p.axe === "h" ? A(p.b, p.c) : A(p.c, p.b), [0.09, 0.055, 0.02], 1.2);
    const ici = g.env.ici;
    if (ici) { const [u, w] = proj(ici[0], ici[1]); g.point(u * s, y + w * s, ep + 0.008, [1, 0.8, 0.45], 1.8, 0.022); }
  },
};
CAT.banc = {
  bloque: true, sol: 0.4,
  regarde: (env, o) => env.versLePlusProche(o, ["tube", "cerisier", "platane"], 6),
  dessin(g, o) {
    const { L, D } = g, h = o.h, mt = o.matiereBanc;
    if (mt === "fer") {                                                    // cast-iron legs, flat iron slats
      for (const u of [-L / 2 + 0.07, L / 2 - 0.07]) for (const v of [-D / 2 + 0.06, D / 2 - 0.06]) g.tube([u, 0, v], [u, h - 0.03, v], 0.017, 0.015, X.FER, 6, "b");
      for (const v of [-D / 2 + 0.06, D / 2 - 0.06]) g.b(-L / 2 + 0.03, L / 2 - 0.03, h - 0.075, h - 0.045, v - 0.012, v + 0.012, X.FER);
      const n = Math.max(3, Math.floor(D / 0.115)), pas = (D - 0.04) / n;
      for (let i = 0; i < n; i++) g.b(-L / 2, L / 2, h - 0.03, h, -D / 2 + 0.02 + i * pas + 0.006, -D / 2 + 0.02 + (i + 1) * pas - 0.006, X.FER, "bas");
    } else if (mt === "chene") {                                           // one plank on two trestles
      g.b(-L / 2, L / 2, h - 0.04, h, -D / 2, D / 2, X.CHENE, "bas");
      for (const u of [-L / 2 + 0.28, L / 2 - 0.28]) {
        for (const s of [-1, 1]) g.poutre([u, 0, s * (D / 2 - 0.04)], [u, h - 0.04, s * 0.05], 0.03, 0.02, X.CHENE);
        g.b(u - 0.03, u + 0.03, h * 0.38, h * 0.38 + 0.04, -D / 2 + 0.08, D / 2 - 0.08, X.CHENE, "");
      }
    } else {                                                               // a block of the room's stone: a slab on a plinth
      const m = mt === "beton" ? X.BETON : mt === "brique" ? X.BRIQUE : X.PIERRE;
      g.b(-L / 2 + 0.03, L / 2 - 0.03, 0, h - 0.07, -D / 2 + 0.03, D / 2 - 0.03, m, "bas");
      g.b(-L / 2, L / 2, h - 0.07, h, -D / 2, D / 2, m, "bas");
    }
  },
};
CAT.tapis = {
  dessin(g, o) {
    const { L, D } = g;                                                    // a coir mat: a hem a little lower than its middle
    g.b(-L / 2, L / 2, 0, 0.014, -D / 2, D / 2, X.COCO, "bas");
    g.b(-L / 2 + 0.04, L / 2 - 0.04, 0.014, Math.max(o.h, 0.02), -D / 2 + 0.04, D / 2 - 0.04, X.COCO, "bas");
  },
};
CAT.tube = {
  bloque: true, sol: 0.45,
  dessin(g, o) {
    // The cathode-ray tube of Aether's film, standing: a black lacquered cabinet on four feet, its bulging screen the only point of light.
    const { L, D } = g, h = o.h, hx = L / 2, hz = D / 2, sw = hx * 0.78, y0 = 0.56 * h / 1.55, y1 = 1.3 * h / 1.55;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.b(u * (hx - 0.07) - 0.04, u * (hx - 0.07) + 0.04, 0, 0.08, v * (hz - 0.07) - 0.04, v * (hz - 0.07) + 0.04, X.NOIR_MAT, "bas");
    g.b(-hx, hx, 0.08, h, -hz, hz, X.LAQUE, "bas");
    g.b(-hx + 0.03, -sw, y0 - 0.04, y1 + 0.04, hz, hz + 0.012, X.NOIR, "bas,dos"); g.b(sw, hx - 0.03, y0 - 0.04, y1 + 0.04, hz, hz + 0.012, X.NOIR, "bas,dos");
    g.b(-sw, sw, y1, y1 + 0.04, hz, hz + 0.012, X.NOIR, "bas,dos"); g.b(-sw, sw, y0 - 0.04, y0, hz, hz + 0.012, X.NOIR, "bas,dos");
    // The screen: a bulging grid, brighter at its heart (the vignette of a tube), cold light.
    const n = g.env.detail > 1 ? 6 : 4, bomb = 0.032, claire = [0.55, 0.66, 0.85];
    const pt = (i, j) => { const x = i / n * 2 - 1, y = j / n * 2 - 1; return g.P(x * sw, y0 + (y + 1) / 2 * (y1 - y0), hz + 0.012 + bomb * (1 - x * x) * (1 - y * y)); };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const ci = (i + 0.5) / n * 2 - 1, cj = (j + 0.5) / n * 2 - 1, e = 0.55 + 1.05 * (1 - Math.min(1, ci * ci * 0.8 + cj * cj * 0.8));
      qh(g.out, pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), g.V(0, 0, 1), lumiere(claire, e));
    }
    for (const u of [-0.12, 0, 0.12]) g.disque(u, y0 - 0.1, hz + 0.013, [0, 0, 1], 0.022, X.ACIER_NOIR, 10);
    g.env.lampe(o, "tube", { type: "spot", p: g.P(0, (y0 + y1) / 2, hz + 0.3), dir: g.V(0, 0, 1), dedans: 55, bord: 95, I: 0.9, portee: 3, couleur: claire, importance: 0.8 });
  },
};
CAT.escabeau = {
  bloque: true, sol: 0.4,
  dessin(g, o) {
    // Two stiles leaning 12 degrees on the wall behind, four treads between them.
    const { L, D } = g, h = o.h, run = h * Math.tan(12 * Math.PI / 180), vTop = -D / 2 + 0.05, vFoot = vTop + run, u = L / 2 - 0.05;
    for (const s of [-1, 1]) g.poutre([s * u, 0, vFoot], [s * u, h, vTop], 0.025, 0.018, X.BOIS_CLAIR);
    for (let k = 1; k <= 4; k++) { const y = k * h / 5, v = vFoot - run * y / h; g.b(-u, u, y - 0.015, y + 0.015, v - 0.1, v + 0.1, X.BOIS_CLAIR, ""); }
    g.b(-u, u, h - 0.03, h, vTop - 0.03, vTop + 0.1, X.BOIS_CLAIR, "");
  },
};
CAT.pompe = {
  bloque: true, sol: 0.5, libre: true,
  dessin(g, o) {
    // A cast-iron pump on a stone plinth, its spout over a stone trough that holds a little still water.
    const { L, D } = g, vb = -D / 2 + 0.15, hh = o.h;
    g.b(-0.16, 0.16, 0, 0.28, vb - 0.14, vb + 0.14, X.PIERRE, "bas");
    g.tube([0, 0.28, vb], [0, 0.42, vb], 0.1, 0.07, X.FONTE, 12, "b");
    g.tube([0, 0.42, vb], [0, hh - 0.1, vb], 0.06, 0.045, X.FONTE, 10);
    g.tube([0, hh - 0.1, vb], [0, hh, vb], 0.078, 0.07, X.FONTE, 10, "ab");
    g.tube([0, hh * 0.78, vb + 0.03], [0, hh * 0.72, vb + 0.26], 0.026, 0.02, X.FONTE, 8, "b");
    g.tube([-0.02, hh - 0.05, vb], [-0.27, hh - 0.2, vb], 0.016, 0.014, X.FONTE, 6, "ab");
    const v0 = vb + 0.2, v1 = D / 2, e = 0.045, top = 0.22;
    g.b(-L / 2, L / 2, 0, top, v0, v0 + e, X.PIERRE, "bas"); g.b(-L / 2, L / 2, 0, top, v1 - e, v1, X.PIERRE, "bas");
    g.b(-L / 2, -L / 2 + e, 0, top, v0 + e, v1 - e, X.PIERRE, "bas"); g.b(L / 2 - e, L / 2, 0, top, v0 + e, v1 - e, X.PIERRE, "bas");
    g.b(-L / 2 + e, L / 2 - e, 0, 0.06, v0 + e, v1 - e, X.PIERRE, "bas");
    g.q([-L / 2 + e, top - 0.05, v0 + e], [L / 2 - e, top - 0.05, v0 + e], [L / 2 - e, top - 0.05, v1 - e], [-L / 2 + e, top - 0.05, v1 - e], [0, 1, 0], X.EAU, "verre");
  },
};
CAT.auvent = {
  mural: true, dos: true, sol: 0.35, nonBloquant: true,
  dessin(g, o) {
    // A flat concrete canopy along the wall of Aether, on two corbels.
    const { L, D } = g, y1 = o.h, y0 = y1 - 0.2;
    g.b(-L / 2, L / 2, y0, y1, 0, D, X.BETON, "");
    for (const u of [-L / 2 + 0.9, L / 2 - 0.9]) {
      g.b(u - 0.1, u + 0.1, y0 - 0.55, y0, 0, 0.06, X.BETON, "dos");
      g.poutre([u, y0 - 0.55, 0.06], [u, y0, 1.0], 0.1, 0.045, X.BETON);
    }
  },
};
CAT["arche-murée"] = {
  mural: true, dos: true,
  dessin(g, o) {
    // A blocked arch: a panel of lighter brick, a round head, set in a dark joint (a scar, a few millimetres in).
    const r = g.L / 2, ymur = o.h - r;
    const forme = (marge, v, m) => {
      const pts = [[-r - marge, 0], [r + marge, 0], [r + marge, ymur]];
      for (let i = 1; i < 12; i++) { const a = i / 12 * Math.PI; pts.push([Math.cos(a) * (r + marge), ymur + Math.sin(a) * (r + marge)]); }
      pts.push([-r - marge, ymur]);
      remplir(g.out, [[0, ymur * 0.5], ...pts, pts[0]].map(([u, y]) => g.P(u, y, v)), g.V(0, 0, 1), m);
    };
    forme(0.035, 0.002, X.JOINT); forme(0, 0.006, X.BRIQUE_CLAIRE);
  },
};
CAT.chaise = {
  bloque: true, sol: 0.4, libre: true,
  dessin(g, o) {
    const { L, D } = g;
    if (o.h > 1) {                                                         // six folding chairs, folded flat and leant against the wall
      const n = 6, pas = (D - 0.06) / n, run = 0.08;
      for (let i = 0; i < n; i++) {
        const v = -D / 2 + 0.04 + i * pas;
        g.poutre([0, 0.02, v + run], [0, o.h - 0.03, v], L / 2 - 0.05, 0.008, X.BOIS_CLAIR);
        for (const s of [-1, 1]) g.poutre([s * (L / 2 - 0.05), 0.02, v + run + 0.03], [s * (L / 2 - 0.05), o.h - 0.03, v + 0.03], 0.011, 0.011, X.ACIER_NOIR);
      }
    } else tabouret(g, o);                                                 // a stool
  },
};
function tabouret(g, o) {
  const r = Math.min(g.L, g.D) / 2 - 0.01, hs = o.h;
  g.cyl(0, 0, r, hs - 0.04, hs, X.BOIS_CLAIR, 16);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4; g.tube([Math.cos(a) * r * 0.6, hs - 0.04, Math.sin(a) * r * 0.6], [Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9], 0.018, 0.015, X.BOIS_CLAIR, 6, "b"); }
  g.tube([-r * 0.75, hs * 0.35, 0], [r * 0.75, hs * 0.35, 0], 0.01, 0.01, X.BOIS_CLAIR, 5, "ab");
}
CAT.tabouret = { libre: true, sol: 0.2, dessin: tabouret };
CAT.radiateur = {
  mural: true, bloque: true, sol: 0.3,
  dessin(g, o) {
    // Twelve cast-iron elements between two collectors, on two feet.
    const { L, D } = g, h = o.h, n = 12, pas = L / n;
    for (let i = 0; i < n; i++) { const u0 = -L / 2 + i * pas + (pas - 0.08) / 2; g.b(u0, u0 + 0.08, 0.1, h - 0.03, -D / 2, -D / 2 + D * 0.7, X.FONTE, "bas,dos"); }
    g.b(-L / 2, L / 2, 0.1, 0.14, -D / 2, -D / 2 + D * 0.55, X.FONTE, "dos"); g.b(-L / 2, L / 2, h - 0.07, h - 0.03, -D / 2, -D / 2 + D * 0.55, X.FONTE, "dos");
    for (const u of [-L / 2 + 0.1, L / 2 - 0.1]) g.b(u - 0.025, u + 0.025, 0, 0.1, -D / 2 + 0.02, -D / 2 + 0.08, X.FONTE, "bas");
  },
};
CAT.rideau = {
  mural: true, dos: true, linteaux: true,
  dessin(g, o) {
    // Black velvet in twelve pleats, hung from a steel rail.
    const { L, D } = g, h = o.h, n = g.env.detail > 1 ? 12 : 6, amp = Math.min(0.04, D * 0.4), pas = L / n;
    for (let i = 0; i < n; i++) {
      const u0 = -L / 2 + i * pas, um = u0 + pas / 2, u1 = u0 + pas;
      for (const [a, b, va, vb] of [[u0, um, 2 * amp, 0.002], [um, u1, 0.002, 2 * amp]]) qh(g.out, g.P(a, 0.02, va), g.P(b, 0.02, vb), g.P(b, h - 0.04, vb), g.P(a, h - 0.04, va), g.V(0, 0, 1), X.VELOURS);
    }
    g.b(-L / 2, L / 2, h - 0.04, h, 0, 0.035, X.ACIER, "bas,dos");
  },
};
CAT.agrandisseur = {
  bloque: true, sol: 0.45,
  dessin(g, o) {
    // The enlarger on its table: a column, a head, a bellows, a lens; its dust cover folded beside it.
    const { L, D } = g, ty = 0.75, hx = L / 2, hz = D / 2;
    g.b(-hx, hx, ty - 0.035, ty, -hz, hz, X.NOIR_MAT, "");
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.b(u * (hx - 0.06) - 0.025, u * (hx - 0.06) + 0.025, 0, ty - 0.035, v * (hz - 0.06) - 0.025, v * (hz - 0.06) + 0.025, X.NOIR_MAT, "bas");
    const ub = -0.12, vb = -hz + 0.25, vc = vb - 0.07, hy0 = o.h - 0.3;
    g.b(ub - 0.19, ub + 0.19, ty, ty + 0.025, vb - 0.17, vb + 0.3, X.ACIER_NOIR, "bas");
    g.b(ub - 0.02, ub + 0.02, ty + 0.025, o.h - 0.02, vb - 0.17, vb - 0.13, X.ACIER_NOIR, "bas");
    g.b(ub - 0.1, ub + 0.1, hy0, o.h, vb - 0.2, vb + 0.06, X.ACIER_NOIR, "bas");
    const fr = [[-0.09, 0.08], [0.09, 0.08], [0.09, -0.08], [-0.09, -0.08]], y2 = hy0 - 0.2;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, [a, b] = fr[i], [c, d] = fr[j];
      qh(g.out, g.P(ub + a, hy0, vc + b), g.P(ub + c, hy0, vc + d), g.P(ub + c * 0.55, y2, vc + d * 0.55), g.P(ub + a * 0.55, y2, vc + b * 0.55), g.V(a + c, 0, b + d), X.TISSU);
    }
    g.cyl(ub, vc, 0.035, y2 - 0.07, y2, X.ACIER_NOIR, 10);
    g.disque(ub, y2 - 0.071, vc, [0, -1, 0], 0.028, X.LAQUE, 10);
    g.b(hx - 0.34, hx - 0.05, ty, ty + 0.05, -hz + 0.2, hz - 0.15, X.TISSU_GRIS, "bas");                 // the folded cover
    g.b(hx - 0.3, hx - 0.09, ty + 0.05, ty + 0.075, -hz + 0.25, hz - 0.2, X.TISSU_GRIS, "bas");
  },
};
CAT.fil = {
  dessin(g, o) {
    // A line stretched at the height of the plan, eight open clothes-pegs.
    const { L } = g, y = o.h, sag = 0.025, n = 14, pinces = 8, yAt = u => y - sag * (1 - (2 * u / L) ** 2);
    for (let i = 0; i < n; i++) { const u0 = -L / 2 + i * L / n, u1 = u0 + L / n; g.ligne([u0, yAt(u0), 0], [u1, yAt(u1), 0], [0.3, 0.27, 0.22], 0.9); }
    for (const s of [-1, 1]) g.b(s * (L / 2 - 0.015) - 0.015, s * (L / 2 - 0.015) + 0.015, y - 0.02, y + 0.02, -0.02, 0.02, X.ACIER_NOIR, "");
    for (let i = 0; i < pinces; i++) {
      const u = -L / 2 + (i + 0.5) * L / pinces, yy = yAt(u), k = (i % 2 ? 1 : -1) * 0.002;
      for (const s of [-1, 1]) g.poutre([u + s * 0.003, yy - 0.004, 0], [u + s * 0.011 + k, yy - 0.075, 0], 0.0045, 0.0045, X.BOIS_PINCE);
    }
  },
};
CAT.feuille = {
  dessin(g, o) { g.b(-g.L / 2, g.L / 2, o.yFeuille, o.yFeuille + 0.004, -g.D / 2, g.D / 2, X.PAPIER, "bas"); },    // a white sheet in the middle tray, under the water
};
CAT["etabli-objets"] = {
  dessin(g, o) {
    // On the bench: a steel rule, a closed cutter, three pots of glue, a roll of tracing paper lying down.
    const { L, D } = g, y = o.y0;
    g.b(-L / 2 + 0.3, -L / 2 + 0.95, y, y + 0.004, -D / 2 + 0.12, -D / 2 + 0.16, X.ACIER, "bas");
    g.b(-L / 2 + 1.2, -L / 2 + 1.33, y, y + 0.012, -D / 2 + 0.2, -D / 2 + 0.23, X.NOIR, "bas");
    for (let i = 0; i < 3; i++) { const u = L / 2 - 1.3 + i * 0.12, v = -D / 2 + 0.35; g.cyl(u, v, 0.035, y, y + 0.07, X.BAC, 12); g.cyl(u, v, 0.036, y + 0.07, y + 0.085, X.NOIR_MAT, 12); }
    g.tube([L / 2 - 0.55, y + 0.035, 0], [L / 2 - 0.15, y + 0.035, 0.05], 0.035, 0.035, X.PAPIER, 12, "ab");
  },
};
CAT["panneau-outils"] = {
  mural: true, dos: true,
  dessin(g, o) {
    // A board of tools painted at their size, a few silhouettes empty (what is missing), three real tools on nails.
    const { L } = g, h = o.h, y0 = 1.0, yn = y0 + h * 0.72;
    g.b(-L / 2, L / 2, y0, y0 + h, 0, 0.025, X.BOIS_SOMBRE, "bas,dos");
    g.env.image({ id: `${o.id}-peinture`, canvas: outilsCanvas(), center: g.P(0, y0 + h / 2, 0.0265), right: [g.R[0], 0, g.R[1]], w: L - 0.08, h: h - 0.08, k: 0.12, salle: o.salle });
    for (const u of [-L * 0.28, L * 0.02, L * 0.3]) g.b(u - 0.004, u + 0.004, yn - 0.004, yn + 0.004, 0.025, 0.05, X.ACIER_NOIR, "bas");
    g.b(-L * 0.28 - 0.012, -L * 0.28 + 0.012, yn - 0.26, yn - 0.015, 0.05, 0.065, X.BOIS_PINCE, "bas");                       // a hammer
    g.b(-L * 0.28 - 0.07, -L * 0.28 + 0.07, yn - 0.06, yn - 0.02, 0.05, 0.075, X.ACIER, "bas");
    g.poutre([L * 0.02, yn - 0.02, 0.06], [L * 0.02 + 0.2, yn - 0.3, 0.06], 0.005, 0.006, X.ACIER);                          // a set-square
    g.poutre([L * 0.02, yn - 0.02, 0.06], [L * 0.02 - 0.04, yn - 0.3, 0.06], 0.005, 0.006, X.ACIER);
    g.b(L * 0.3 - 0.01, L * 0.3 + 0.01, yn - 0.22, yn - 0.02, 0.05, 0.065, X.BOIS_PINCE, "bas");                             // a brush
    g.b(L * 0.3 - 0.018, L * 0.3 + 0.018, yn - 0.3, yn - 0.22, 0.05, 0.07, X.NOIR, "bas");
  },
};
CAT.carnet = {
  dessin(g, o) {
    const { L, D } = g, y = o.y0;
    g.b(-L / 2, L / 2, y, y + 0.03, -D / 2, D / 2, X.CUIR, "bas");
    g.tube([L * 0.2, y + 0.037, D * 0.3], [-L * 0.25, y + 0.037, -D * 0.15], 0.004, 0.004, X.BOIS_PINCE, 6, "ab");
  },
};
CAT["galerie-haute"] = {
  dessin(g, o) {
    // A gallery whose soffit is at the plan's height: planks above, a fascia, an iron rail on the free edges, columns or corbels below.
    const { L, D } = g, y0 = o.h, y1 = y0 + 0.16, libres = o.bordsLibres || [];
    g.b(-L / 2, L / 2, y1 - 0.04, y1, -D / 2, D / 2, X.CHENE, "bas");
    g.b(-L / 2, L / 2, y0, y1 - 0.04, -D / 2, D / 2, X.BOIS_SOMBRE, "haut");
    const cote = { g: [-L / 2, null, 1], d: [L / 2, null, -1], dos: [null, -D / 2, 1], face: [null, D / 2, -1] };
    for (const nom of libres) {
      const [u, v, vers] = cote[nom], long = u === null ? L : D, n = Math.max(2, Math.round(long / 1.2)), pas = long / n;
      const P = t => (u === null ? [t - long / 2, v] : [u, t - long / 2]);
      for (let i = 0; i <= n; i++) { const [a, b] = P(i * pas); g.at(a, b).b(a - 0.015, a + 0.015, y1, y1 + 1.0, b - 0.015, b + 0.015, X.FER, "bas"); }
      const [a0, b0] = P(0), [a1, b1] = P(long);
      for (const hy of [1.0, 0.55]) g.b(Math.min(a0, a1) - 0.02, Math.max(a0, a1) + 0.02, y1 + hy - 0.02, y1 + hy + 0.02, Math.min(b0, b1) - 0.02, Math.max(b0, b1) + 0.02, X.FER, "bas");
      if (o.supports === "colonnes") for (const t of [0.22, long - 0.22]) { const [a, b] = P(t); g.at(a, b).cyl(a - (u === null ? 0 : vers * 0.0), b - (v === null ? 0 : vers * 0.0), 0.09, 0, y0, X.CHENE, 14); }
      else for (let i = 0; i <= n; i++) {                                    // corbels: a steel strut from the upright's foot up to the soffit
        const [a, b] = P(i * pas);
        g.at(a, b).poutre(u === null ? [a, y0 - 0.45, b + vers * 0.05] : [a + vers * 0.05, y0 - 0.45, b], u === null ? [a, y0, b + vers * 0.3] : [a + vers * 0.3, y0, b], 0.02, 0.012, X.ACIER_NOIR);
      }
    }
  },
};
CAT.echelle = {
  sol: 0.2, appui: "rayons", profond: true,
  dessin(g, o) {
    // A rolling library ladder leaning on the shelves, its two wheels on a brass rail along their top.
    const { L, D } = g, h = o.h, run = D - 0.1, vTop = -D / 2 + 0.03, vFoot = vTop + run, u = L / 2 - 0.02;
    for (const s of [-1, 1]) g.poutre([s * u, 0, vFoot], [s * u, h, vTop], 0.017, 0.012, X.BOIS_CLAIR);
    for (let i = 1; i <= 14; i++) { const y = i * h / 15, v = vFoot - run * y / h; g.tube([-u, y, v], [u, y, v], 0.008, 0.008, X.BOIS_CLAIR, 5, "ab"); }
    for (const s of [-1, 1]) g.tube([s * u, h - 0.04, vTop - 0.0], [s * u, h - 0.04, vTop - 0.04], 0.03, 0.03, X.LAITON, 8, "ab");
    g.tube([-u - 0.02, h - 0.04, vTop - 0.04], [u + 0.02, h - 0.04, vTop - 0.04], 0.009, 0.009, X.LAITON, 6, "ab");
  },
};
CAT.chariot = {
  bloque: true, sol: 0.4,
  dessin(g, o) {
    const { L, D } = g, h = o.h, hx = L / 2 - 0.03, hz = D / 2 - 0.03;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.b(u * hx - 0.015, u * hx + 0.015, 0.09, h, v * hz - 0.015, v * hz + 0.015, X.BOIS_SOMBRE, "bas"); g.cyl(u * hx, v * hz, 0.04, 0, 0.08, X.ACIER_NOIR, 8); }
    for (const y of [0.18, 0.5, h - 0.02]) g.b(-hx, hx, y, y + 0.025, -hz, hz, X.BOIS_SOMBRE, "bas");
  },
};
CAT.mousse = {
  libre: true,
  dessin(g, o) {
    // A decal with an irregular fringe, 4 mm over the ground.
    const rnd = rng(graineDe(o.x, o.z)), n = 24, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU, k = 0.78 + 0.22 * rnd(); pts.push([Math.cos(a) * g.L / 2 * k, Math.sin(a) * g.D / 2 * k]); }
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; tri(g.out, g.P(0, 0.004, 0), g.P(b[0], 0.004, b[1]), g.P(a[0], 0.004, a[1]), [0, 1, 0], X.MOUSSE); }
  },
};
CAT["banc-du-ciel"] = {
  bloque: true, sol: 0.4, deborde: 0.4,
  regarde: (env, o) => env.centreDe("oculus", o.salle),
  dessin(g, o) {
    // A stone bench at the edge of the disc of sky, its back leaning to the angle the plan gives: one sits and looks up.
    const { L, D } = g, h = o.h, t = (o.y_dossier_deg ?? 35) * Math.PI / 180, long = 0.6;
    g.b(-L / 2 + 0.03, L / 2 - 0.03, 0, h - 0.07, -D / 2 + 0.03, D / 2 - 0.03, X.PIERRE, "bas");
    g.b(-L / 2, L / 2, h - 0.07, h, -D / 2, D / 2, X.PIERRE, "bas");
    g.poutre([0, h - 0.02, -D / 2 + 0.06], [0, h - 0.02 + long * Math.cos(t), -D / 2 + 0.06 - long * Math.sin(t)], L / 2 - 0.03, 0.045, X.PIERRE);
  },
};
CAT["grille-eau"] = {
  nonBloquant: true,
  dessin(g, o) {
    // A ring of bronze grating on the floor under the disc of sky: the rain falls on it and runs away; the rest of the floor stays dry.
    const R = Math.max(o.w, o.d) / 2, r = R - 0.35, n = g.env.detail > 1 ? 48 : 24, y = 0.02;
    const P = (a, rr, yy = y) => g.P(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, b = (i + 1) / n * TAU;
      qh(g.out, P(a, r), P(b, r), P(b, R), P(a, R), [0, 1, 0], X.BRONZE);
      if (g.env.detail > 1) { const m = (a + b) / 2, e = (b - a) * 0.18; qh(g.out, P(m - e, r + 0.06, y + 0.001), P(m + e, r + 0.06, y + 0.001), P(m + e, R - 0.06, y + 0.001), P(m - e, R - 0.06, y + 0.001), [0, 1, 0], X.JOINT); }
    }
  },
};
CAT.regard = {
  libre: true, nonBloquant: true,
  dessin(g, o) {
    const r = Math.max(o.w, o.d) / 2;                               // a cast-iron cover in the gravel: a disc, a raised rim, a cross of ribs
    g.cyl(0, 0, r, 0, 0.02, X.FONTE, 20); g.cyl(0, 0, r * 0.82, 0.02, 0.026, X.FER, 20);
    for (const a of [0, Math.PI / 2]) g.b(-r * 0.8 * Math.cos(a) - 0.008, r * 0.8 * Math.cos(a) + 0.008, 0.026, 0.03, -r * 0.8 * Math.sin(a) - 0.008, r * 0.8 * Math.sin(a) + 0.008, X.FONTE);
  },
};
CAT.meneau = {
  libre: true, nonBloquant: true,
  dessin(g, o) { g.b(-g.L / 2, g.L / 2, o.y0, o.y0 + o.h, -g.D / 2, g.D / 2, X.ACIER_NOIR, "bas,haut"); },       // a thin iron bar in the glass
};
CAT["cadre-porte"] = {
  nonBloquant: true,
  dessin(g, o) {
    const porte = g.env.portes.find(q => (q.axe === "v" ? Math.abs(q.c - o.x) < 0.3 && o.z >= q.a && o.z <= q.b : Math.abs(q.c - o.z) < 0.3 && o.x >= q.a && o.x <= q.b));
    const L = porte ? Math.min(g.L, porte.b - porte.a) : g.L, { D } = g, h = o.h, e = 0.12;       // the brass frame of the glazed door, no wider than the door: two uprights, a lintel, a sill
    for (const s of [-1, 1]) g.b(s * (L / 2 - e / 2) - e / 2, s * (L / 2 - e / 2) + e / 2, 0, h, -D / 2, D / 2, X.LAITON, "bas");
    g.b(-L / 2, L / 2, h - e, h, -D / 2, D / 2, X.LAITON, "bas"); g.b(-L / 2 + e, L / 2 - e, 0, 0.02, -D / 2, D / 2, X.LAITON, "");
  },
};
CAT.grille = {
  mural: true, dos: true, nonBloquant: true,
  dessin(g, o) {
    const { L } = g, y0 = o.y ?? 0.3, h = o.h;                       // a brass ventilation grille: a plate, slats
    g.b(-L / 2, L / 2, y0, y0 + h, 0, 0.012, X.LAITON, "bas,dos");
    for (let i = 0; i < 6; i++) { const y = y0 + 0.03 + i * (h - 0.06) / 6; g.b(-L / 2 + 0.03, L / 2 - 0.03, y, y + 0.012, 0.012, 0.014, X.JOINT, "bas,dos"); }
  },
};
CAT["descente-eau"] = {
  mural: true, dos: true, nonBloquant: true,
  dessin(g, o) {
    const r = Math.min(o.w, o.d) / 2 - 0.012, h = o.h, v = Math.min(o.w, o.d) / 2;       // a zinc downpipe on brackets, a shoe at its foot
    g.tube([0, 0.12, v], [0, h, v], r, r, X.ZINC, 8, "b");
    g.tube([0, 0.12, v], [0, 0.04, v + 0.1], r, r * 0.9, X.ZINC, 8, "b");
    for (let y = 1.0; y < h - 0.3; y += 1.6) g.b(-r - 0.012, r + 0.012, y, y + 0.03, 0, v + r + 0.01, X.ACIER_NOIR, "bas,dos");
  },
};
CAT.interrupteur = {
  mural: true, dos: true, nonBloquant: true, libre: true,
  dessin(g, o) {
    const { L, D } = g, y0 = o.y ?? 1.2, h = o.h, pw = Math.min(L, 0.09), ep = Math.min(D, 0.014);   // a porcelain switch: a plate, a little button
    g.b(-pw / 2, pw / 2, y0, y0 + h, 0, ep, X.PORCELAINE, "bas,dos");
    g.cyl(0, ep + 0.004, 0.012, y0 + h * 0.4, y0 + h * 0.6, X.PORCELAINE, 8);
  },
};
CAT.rail = {
  nonBloquant: true,
  dessin(g, o) {
    // A black track hung from the ceiling by rods: the fittings of the spots (the lamps' module) hang under it.
    const { L } = g, y = o.h, H = g.hs, n = Math.max(2, Math.round(L / 3));
    g.b(-L / 2, L / 2, y - 0.045, y, -0.03, 0.03, X.NOIR, "");
    if (H - y > 0.3) for (let i = 0; i <= n; i++) { const u = -L / 2 + L * i / n; g.at(u, 0).tube([u, y, 0], [u, H, 0], 0.006, 0.006, X.ACIER_NOIR, 5, ""); }
  },
};
CAT.radio = {
  libre: true, nonBloquant: true,
  dessin(g, o) {
    const { L, D } = g, y = o.y ?? 0.75, h = o.h;                    // a little wooden radio: a grille of fabric, a dial, two knobs
    g.b(-L / 2, L / 2, y, y + h, -D / 2, D / 2, X.BOIS_SOMBRE, "bas");
    g.q([-L / 2 + 0.02, y + 0.03, D / 2 + 0.001], [-0.01, y + 0.03, D / 2 + 0.001], [-0.01, y + h - 0.03, D / 2 + 0.001], [-L / 2 + 0.02, y + h - 0.03, D / 2 + 0.001], [0, 0, 1], X.TISSU);
    g.disque(L * 0.25, y + h * 0.62, D / 2 + 0.002, [0, 0, 1], 0.02, X.LAITON, 12);
    for (const u of [0.05, 0.1]) g.disque(L * 0.1 + u, y + h * 0.28, D / 2 + 0.002, [0, 0, 1], 0.009, X.LAITON, 8);
  },
};
CAT.tuyau = {
  libre: true, nonBloquant: true, sol: 0.1,
  dessin(g, o) {
    const R = Math.min(o.w, o.d) / 2 - 0.02, n = g.env.detail > 1 ? 16 : 8;     // a garden hose coiled in three turns
    for (let k = 0; k < 3; k++) {
      const r = R - k * 0.025, y = 0.025 + k * 0.045;
      for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; g.tube([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(b) * r, y, Math.sin(b) * r], 0.02, 0.02, X.CAOUTCHOUC, 5, ""); }
    }
  },
};
CAT["porte-fermee"] = {
  mural: true, dos: true, nonBloquant: true,
  dessin(g, o) {
    const { L, D } = g, h = o.h;                                      // a maintenance door of grey-green steel, shut: a frame, a panel, two hinges, a lock, nothing written
    g.b(-L / 2, -L / 2 + 0.06, 0, h, 0, D * 0.8, X.ACIER_VERT, "bas,dos"); g.b(L / 2 - 0.06, L / 2, 0, h, 0, D * 0.8, X.ACIER_VERT, "bas,dos"); g.b(-L / 2, L / 2, h - 0.06, h, 0, D * 0.8, X.ACIER_VERT, "bas,dos");
    g.b(-L / 2 + 0.06, L / 2 - 0.06, 0.01, h - 0.06, D * 0.3, D * 0.62, X.ACIER_VERT, "bas,dos");
    for (const y of [0.35, h / 2, h - 0.4]) g.cyl(L / 2 - 0.03, D * 0.85, 0.012, y - 0.05, y + 0.05, X.ACIER_NOIR, 6);
    g.cyl(-L / 2 + 0.14, D * 0.62 + 0.006, 0.018, h * 0.48, h * 0.48 + 0.04, X.LAITON, 10);
  },
};
CAT.placard = {
  mural: true, dos: true, nonBloquant: true, deborde: 0.25,
  dessin(g, o) {
    // A shallow maintenance cupboard, its door ajar by twenty centimetres: a broom and a bucket in the strip of light.
    const { L, D } = g, h = o.h, e = 0.02, W = L - 2 * e, x0 = -L / 2 + e, ouv = Math.asin(Math.min(0.9, 0.2 / W));
    g.b(-L / 2, L / 2, 0, h, 0, e, X.BOIS_SOMBRE, "bas,dos");
    g.b(-L / 2, -L / 2 + e, 0, h, 0, D, X.BOIS_SOMBRE, "bas,dos"); g.b(L / 2 - e, L / 2, 0, h, 0, D, X.BOIS_SOMBRE, "bas,dos");
    g.b(-L / 2, L / 2, h - e, h, 0, D, X.BOIS_SOMBRE, "bas,dos");
    const A = g.P(x0, 0.01, D), Bq = g.P(x0 + W * Math.cos(ouv), 0.01, D + W * Math.sin(ouv)), Cq = g.P(x0 + W * Math.cos(ouv), h - 0.02, D + W * Math.sin(ouv)), Dq = g.P(x0, h - 0.02, D);
    qh(g.out, A, Bq, Cq, Dq, g.V(-Math.sin(ouv), 0, Math.cos(ouv)), X.BOIS_SOMBRE);        // the leaf, hinged on the left, its free edge 20 cm out
    qh(g.out, A, Bq, Cq, Dq, g.V(Math.sin(ouv), 0, -Math.cos(ouv)), X.BOIS_SOMBRE);
    g.q([-L / 2 + e, 0.02, e + 0.003], [L / 2 - e, 0.02, e + 0.003], [L / 2 - e, h - 0.03, e + 0.003], [-L / 2 + e, h - 0.03, e + 0.003], [0, 0, 1], M([0.02, 0.018, 0.016], 0.9, KIND.LAQUE));
    g.q([L / 2 - e - 0.012, 0.05, e + 0.01], [L / 2 - e - 0.012, 0.05, D - 0.01], [L / 2 - e - 0.012, h - 0.05, D - 0.01], [L / 2 - e - 0.012, h - 0.05, e + 0.01], [-1, 0, 0], lumiere([1, 0.78, 0.5], 0.6));   // the strip of light inside
    g.tube([-0.08, 0.02, D * 0.55], [-0.06, 1.35, D * 0.55 - 0.02], 0.011, 0.011, X.BOIS_CLAIR, 6, "ab");                      // a broom
    g.b(-0.16, 0.04, 0.02, 0.1, D * 0.55 - 0.05, D * 0.55 + 0.03, X.BOIS_PINCE, "bas");
    g.cyl(0.0, D * 0.52, 0.085, 0.02, 0.26, X.ZINC, 14, false, false); g.cyl(0.0, D * 0.52, 0.078, 0.03, 0.26, X.ZINC, 14, true, false);
  },
};
CAT.platane = { bloque: true, libre: true, rond: true, dessin: (g, o) => arbre(g, o, "platane") };
CAT.cerisier = { bloque: true, libre: true, rond: true, dessin: (g, o) => arbre(g, o, "cerisier") };
for (const lampe of ["lampe", "lampadaire", "suspension"]) CAT[lampe] = { lotA: true, libre: true, dessin() {} };
// The model-maker's lamp on its arm, clamped at the corner of the table (D170 (d) 391): a heavy foot and a pole stand with the room; the ARM and the HEAD (what the visitor's hand
// turns about the pole: rendu.lampe(i, heure)) are written apart, in `env.bras`, to be drawn with a turn of their own; the lamp's light is the walls' module's (lampesDePlan),
// placed at the head. The arm reaches over the table (toward the centre of the model), its elbow a little high, its head a shade with a bulb in it.
CAT["lampe-a-bras"] = {
  libre: true, sol: 0.5,
  dessin(g, o) {
    const MQ = g.env.maquette, h = o.h, x = o.x, z = o.z, ref = MQ ? [MQ.cx, MQ.cz] : g.env.ici || [x, z - 1];
    const l = Math.hypot(ref[0] - x, ref[1] - z) || 1, ux = (ref[0] - x) / l, uz = (ref[1] - z) / l, yp = h * 0.72;
    g.cyl(0, 0, 0.13, 0, 0.045, X.FONTE, 16, false, true);                      // the heavy foot
    g.cyl(0, 0, 0.018, 0.045, yp, X.FER, 8, false, true);                        // the pole
    const S = [], coude = [x + ux * 0.34, yp + 0.1, z + uz * 0.34], tete = [x + ux * 0.7, h - 0.02, z + uz * 0.7];
    CYL(S, x, z, 0.032, yp - 0.03, yp + 0.04, X.FONTE, 12, false, true);        // the joint on the pole's head
    tube(S, [x, yp, z], coude, 0.011, 0.011, X.ACIER_NOIR, 8, "ab");              // the arm, in two pieces
    tube(S, coude, tete, 0.011, 0.011, X.ACIER_NOIR, 8, "ab");
    tube(S, [tete[0], tete[1], tete[2]], [tete[0], tete[1] - 0.15, tete[2]], 0.04, 0.1, X.NOIR, 16, "a");            // the shade
    DISQUE(S, [tete[0], tete[1] - 0.13, tete[2]], [0, -1, 0], 0.07, lumiere([1, 0.78, 0.56], 5), 14);                   // its bulb, always lit
    g.env.bras = { px: x, pz: z, cellule: g.cur.cellule, sommets: S, tete: [tete[0], tete[1] - 0.14, tete[2]] };
  },
};

// ---------- Trees: a conical trunk and three levels of branches, a seed taken from the position (stable), twigs as lines ----------
function arbre(g, o, espece) {
  const rnd = rng(graineDe(o.x, o.z) + (espece === "platane" ? 11 : 29)), h = o.h, det = g.env.detail, platane = espece === "platane", salle = g.env.salles.get(o.salle);
  const rBase = platane ? clamp(h * 0.032, 0.12, 0.3) : clamp(h * 0.03, 0.07, 0.14);
  const tronc = h * (platane ? 0.36 : 0.24), seg = det > 1 ? 10 : 7, segB = det > 1 ? 6 : 5, base = g.P(0, 0, 0);
  const segs = [], bouts = [], niveaux = det > 1 ? 3 : 2;
  const tr = (a, b, r0, r1, n) => segs.push({ a, b, r0, r1, n });
  tr(base, add(base, [0, 0.35, 0]), rBase * 1.35, rBase * 1.02, seg);                                          // the flare of the roots
  const inc = [(rnd() - 0.5) * 0.08 * h, 0, (rnd() - 0.5) * 0.08 * h];
  const mid = add(base, [inc[0] * 0.4, tronc * 0.55, inc[2] * 0.4]), top = add(base, [inc[0], tronc, inc[2]]);
  tr(add(base, [0, 0.35, 0]), mid, rBase * 1.02, rBase * 0.82, seg); tr(mid, top, rBase * 0.82, rBase * 0.66, seg);
  const rame = (p, d, long, r, niv) => {
    const fin = add(p, mul(d, long));
    tr(p, fin, r, r * 0.64, Math.max(4, segB - niv));
    if (niv >= niveaux) { bouts.push([fin, d, long]); return; }
    const n = niv === 0 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const az = (i / n + rnd() * 0.3) * TAU + niv, ouverture = (niv === 0 ? 0.6 : 0.5) + rnd() * 0.25;
      let nd = norme(add(mul(d, 0.45), add(mul([Math.cos(az), 0, Math.sin(az)], ouverture), [0, 0.28 + rnd() * 0.22, 0])));
      if (!platane && niv === 0) nd = norme(add(nd, [0, -0.1, 0]));
      rame(fin, nd, long * (0.66 + rnd() * 0.12), r * 0.6, niv + 1);
    }
  };
  const long0 = (h - tronc) * (platane ? 0.46 : 0.62), limbes = platane ? 5 : 4;
  for (let i = 0; i < limbes; i++) {
    const az = (i / limbes + rnd() * 0.12) * TAU;
    rame(top, norme([Math.cos(az) * 0.7, 0.75 + rnd() * 0.25, Math.sin(az) * 0.7]), long0 * (0.8 + rnd() * 0.3), rBase * 0.5, 0);
  }
  rame(top, norme([inc[0], 1, inc[2]]), long0 * 0.5, rBase * 0.5, niveaux);                                    // the leader ends the trunk
  // The crown is fitted to its place: under the height the plan gives, and inside its room (the walls are not crossed by a branch).
  const pts = segs.flatMap(t => [t.a, t.b]);
  let sy = Math.min(1, (h * 0.98) / Math.max(...pts.map(p => p[1] - base[1])) || 1), sh = 1;
  if (salle) for (const p of pts) {
    const dx = p[0] - base[0], dz = p[2] - base[2], m = 0.45;
    if (dx > 1e-9) sh = Math.min(sh, (salle.x1 - m - base[0]) / dx); else if (dx < -1e-9) sh = Math.min(sh, (base[0] - salle.x0 - m) / -dx);
    if (dz > 1e-9) sh = Math.min(sh, (salle.z1 - m - base[2]) / dz); else if (dz < -1e-9) sh = Math.min(sh, (base[2] - salle.z0 - m) / -dz);
  }
  sh = clamp(sh, 0.3, 1);
  const fit = p => [base[0] + (p[0] - base[0]) * sh, base[1] + (p[1] - base[1]) * sy, base[2] + (p[2] - base[2]) * sh];
  for (const t of segs) tube(g.out, fit(t.a), fit(t.b), t.r0, t.r1, X.ECORCE, t.n);
  if (det > 1) for (const [fin, d, long] of bouts) {                                                            // twigs: thin lines from each last branch
    const f0 = fit(fin);
    for (let k = 0; k < 3; k++) {
      const az = rnd() * TAU, e = fit(add(fin, add(mul(d, long * 0.45), [Math.cos(az) * long * 0.32, (rnd() - 0.3) * long * 0.25, Math.sin(az) * long * 0.32])));
      ligne(g.env.lignes, f0, e, [0.06, 0.05, 0.045], 1);
    }
  }
}

// ---------- Furniture ----------
CAT.table = {
  bloque: true, sol: 0.45,
  dessin(g, o) {
    // The maquettiste's table, and on it the museum at the scale the engine finds (the largest that fits): walls of card cut from the plan's
    // pieces, the floors tinted, the open-air spaces without roof. The visitor and the guide are two points of light, drawn by the film.
    const { L, D } = g, y = o.source === "meuble" ? o.hauteurTable : o.h || 0.75;
    g.b(-L / 2, L / 2, y - 0.04, y, -D / 2, D / 2, X.LAQUE, "");
    if (o.source !== "meuble") {                                                // a table of the decor: only a table
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.b(u * (L / 2 - 0.06) - 0.03, u * (L / 2 - 0.06) + 0.03, 0, y - 0.04, v * (D / 2 - 0.06) - 0.03, v * (D / 2 - 0.06) + 0.03, X.NOIR_MAT, "bas");
      return;
    }
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.b(u * (L / 2 - 0.12) - 0.04, u * (L / 2 - 0.12) + 0.04, 0, y - 0.04, v * (D / 2 - 0.12) - 0.04, v * (D / 2 - 0.12) + 0.04, X.NOIR_MAT, "bas");
    for (const s of [-1, 1]) g.b(-L / 2 + 0.12, L / 2 - 0.12, y - 0.14, y - 0.04, s * (D / 2 - 0.12) - 0.015, s * (D / 2 - 0.12) + 0.015, X.NOIR_MAT, "haut");
    const mq = g.env.maquette;
    if (!mq) return;                               // no model in this plan: the table is only a table
    const k = mq.echelle, M2 = (x, z) => [mq.cx + (x - mq.ox) * k, mq.cz + (z - mq.oz) * k];
    for (const s of g.env.salles.values()) {
      const [ax, az] = M2(s.x0, s.z0), [bx, bz] = M2(s.x1, s.z1);
      g.cell((ax + bx) / 2, (az + bz) / 2);
      qh(g.out, [ax, y + 0.002, bz], [bx, y + 0.002, bz], [bx, y + 0.002, az], [ax, y + 0.002, az], [0, 1, 0], mat("papier.carton", g.env.teinteMaquette(s), 0.8, KIND.PAPIER));
    }
    for (const p of g.env.pieces) {
      if (p.cloison) continue;
      const hm = 0.04 + 0.28 * p.haut * k, t = p.e * k / 2, a = p.axe === "h" ? M2(p.a, p.c) : M2(p.c, p.a), b = p.axe === "h" ? M2(p.b, p.c) : M2(p.c, p.b);
      g.cell((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (p.axe === "h") B(g.out, a[0] - t, y, a[1] - t, b[0] + t, y + hm, a[1] + t, X.CARTON, "bas"); else B(g.out, a[0] - t, y, a[1] - t, a[0] + t, y + hm, b[1] + t, X.CARTON, "bas");
    }
  },
};
CAT.etabli = {
  bloque: true, sol: 0.4,
  dessin(g, o) {
    const { L, D } = g, y = o.hauteurTable;
    g.b(-L / 2, L / 2, y - 0.04, y, -D / 2, D / 2, X.BOIS_SOMBRE, "");
    for (const u of [-L / 2 + 0.08, L / 2 - 0.08]) for (const v of [-D / 2 + 0.06, D / 2 - 0.06]) g.b(u - 0.035, u + 0.035, 0, y - 0.04, v - 0.035, v + 0.035, X.BOIS_SOMBRE, "bas");
    g.b(-L / 2 + 0.1, L / 2 - 0.1, y - 0.12, y - 0.04, -D / 2 + 0.03, D / 2 - 0.03, X.BOIS_SOMBRE, "haut");
    g.b(-L / 4 - 0.25, -L / 4 + 0.25, y - 0.115, y - 0.045, D / 2 - 0.03, D / 2 - 0.02, X.ACIER_NOIR, "bas,dos");
  },
};
CAT.paillasse = {
  bloque: true, sol: 0.5,
  dessin(g, o) {
    const { L, D } = g, y = o.hauteurTable;
    g.b(-L / 2, L / 2, 0, y - 0.04, -D / 2, D / 2, X.NOIR_MAT, "bas");
    g.b(-L / 2, L / 2, y - 0.04, y, -D / 2, D / 2, X.ACIER, "bas");
  },
};
CAT.bureau = {
  bloque: true, sol: 0.45,
  dessin(g, o) {
    const { L, D } = g;
    g.b(-L / 2, L / 2, 0.7, 0.74, -D / 2, D / 2, X.BUREAU, "");
    for (const s of [-1, 1]) g.b(s * (L / 2 - 0.02) - 0.02, s * (L / 2 - 0.02) + 0.02, 0, 0.7, -D / 2, D / 2, X.NOIR, "bas");
    g.q([-L / 2 + 0.3, 0.695, -D / 2 + 0.05], [L / 2 - 0.3, 0.695, -D / 2 + 0.05], [L / 2 - 0.3, 0.695, -D / 2 + 0.09], [-L / 2 + 0.3, 0.695, -D / 2 + 0.09], [0, -1, 0], lumiere(g.env.teinte("--acc-worlds"), 3));
  },
};
CAT.tour = {
  bloque: true, sol: 0.4,
  dessin(g, o) {
    const { L, D } = g, hs = 0.52, jeux = g.env.teinte("--acc-games");
    g.b(-L / 2, L / 2, 0, hs, -D / 2, D / 2, X.NOIR, "bas");
    g.q([-L / 2 + 0.02, 0.02, D / 2 + 0.001], [L / 2 - 0.02, 0.02, D / 2 + 0.001], [L / 2 - 0.02, hs - 0.02, D / 2 + 0.001], [-L / 2 + 0.02, hs - 0.02, D / 2 + 0.001], [0, 0, 1], M([0.012, 0.012, 0.016], 0.5, KIND.LAQUE));
    for (let i = 0; i < 3; i++) g.disque(-L * 0.2, 0.12 + i * 0.14, D / 2 + 0.003, [0, 0, 1], 0.05, lumiere(i === 1 ? g.env.teinte("--acc-worlds") : jeux, 2.2), 20);
    g.q([-L / 2, 0.01, D / 2 + 0.008], [L / 2, 0.01, D / 2 + 0.008], [L / 2, hs - 0.01, D / 2 + 0.008], [-L / 2, hs - 0.01, D / 2 + 0.008], [0, 0, 1], M(jeux, 0.03, KIND.LAQUE, 0.02), "verre");
  },
};
CAT.rayons = {
  bloque: true, sol: 0.5,
  dessin(g, o) {
    // Shelves of walnut: uprights about every 1.4 m, seven shelves lit from under their front edge; a bay of 0.6 m with no low shelf where the
    // book stands; one more level over every gallery of the same wall (a lit shelf too high to reach, empty).
    const { L, D } = g, ET = [0.08, 0.5, 0.92, 1.34, 1.76, 2.18, 2.6], chaud = g.env.blanc("chaud"), br = o.breche;
    const niveau = (u0, u1, base, haut, etages, bas) => {
      const xs = [];
      const nn = Math.max(1, Math.round((u1 - u0) / 1.4));
      for (let i = 0; i <= nn; i++) xs.push(u0 + (u1 - u0) * i / nn);
      if (br && !bas) { for (let i = xs.length - 1; i >= 0; i--) if (Math.abs(xs[i] - br.u) < 0.45 && xs[i] > u0 + 1e-6 && xs[i] < u1 - 1e-6) xs.splice(i, 1); xs.push(br.u - 0.3, br.u + 0.3); xs.sort((a, b) => a - b); }
      for (const u of xs) g.at(u, 0).b(u - 0.02, u + 0.02, base, base + haut, -D / 2, D / 2, X.NOYER, "bas");
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1], dansBreche = br && !bas && a >= br.u - 0.31 && b <= br.u + 0.31;
        g.at((a + b) / 2, 0);
        g.b(a, b, base, base + haut, -D / 2, -D / 2 + 0.04, X.NOYER, "bas,face");
        for (const e of etages) {
          if (dansBreche && e < br.haut - 0.05) continue;
          const y = base + e;
          g.b(a, b, y - 0.025, y, -D / 2, D / 2, X.NOYER, "");
          if (e >= 0.3 && e <= 2.5) g.q([a + 0.04, y - 0.026, D / 2 - 0.05], [b - 0.04, y - 0.026, D / 2 - 0.05], [b - 0.04, y - 0.026, D / 2 - 0.03], [a + 0.04, y - 0.026, D / 2 - 0.03], [0, -1, 0], lumiere(chaud, 0.7));
        }
      }
    };
    niveau(-L / 2, L / 2, 0, 2.66, ET, false);
    for (const gal of o.galeries || []) niveau(gal.u0, gal.u1, gal.y1, 2.1, [0.1, 0.52, 0.94, 1.36, 1.78], true);
  },
};

// ---------- Works ----------
CAT.carte = {
  sol: 0.5, libre: true, rondEmpreinte: 1.35,
  dessin(g, o) {
    // Aether's map on its round plinth: a dark slab, brass rings, the links of the page's map in lines, the nodes floating over it.
    const env = g.env, cx = o.x, cz = o.z, gold = env.teinte("--acc-aether");
    if (!env.CARTE || !env.CARTE.noeuds) return;
    g.cyl(0, 0, 1.35, 0, 0.94, X.LAQUE, 48); g.cyl(0, 0, 1.35, 0.94, 0.98, X.LAITON, 48);
    g.disque(0, 0.981, 0, [0, 1, 0], 1.3, M([0.01, 0.009, 0.012], 0.12, KIND.LAQUE), 48);
    cercleLignes(env.lignes, cx, 0.99, cz, 1.3, gold, 1.4); cercleLignes(env.lignes, cx, 1.06, cz, 2.25, gold, 0.3);
    const noeuds = new Map(env.CARTE.noeuds.map(n => {
      const at = [cx + (n.x - 500) / 1000 * 4.2, n.kind === "core" ? 1.62 : 1.24 + (n.kind === "inscrit" ? -0.08 : 0), cz + (n.y - 300) / 660 * 2.8];
      const col = env.teinte({ core: "--acc-aether", noyau: "--acc-writing", code: "--acc-dev", future: "--acc-worlds-text", vision: "--acc-worlds-text", inscrit: "--dim" }[n.kind] || "--paper");
      return [n.id, { ...n, at, col, eclat: n.id === "lumina" ? 0.25 : 1, pulse: n.id !== "lumina" }];     // Lumina is not lit yet: a quarter, and it does not breathe
    }));
    for (const [a, b] of env.CARTE.liens) { const A = noeuds.get(a), Bn = noeuds.get(b); ligne(env.lignes, A.at, Bn.at, A.id === "lumina" || Bn.id === "lumina" ? gold : A.col, 1.1); }
    for (const n of noeuds.values()) ligne(env.lignes, [n.at[0], 0.99, n.at[2]], n.at, n.col, 0.3);
    for (const n of noeuds.values()) {
      const nom = n.id === "la-lumina" ? "LA LUMINA" : n.id === "thehive" ? "THEHIVE" : n.id.toUpperCase();
      env.signes.push({ lines: [{ text: nom, family: env.polices.MONO, size: 26, weight: 500, spacing: "3px" }], center: [n.at[0], n.at[1] + (n.kind === "core" ? 0.3 : 0.17), n.at[2]], right: null, h: n.kind === "core" ? 0.11 : 0.075, col: n.col, k: 1.4, billboard: true, salle: o.salle });
    }
    env.carte = { centre: [cx, cz], noeuds };
  },
};
CAT.vitrine = {
  sol: 0.45, libre: true, vitrine: true,
  dessin(g, o) {
    // A plinth, a glass case on thin posts under a lid with a light inside, a ring and a point of light in it, a name plate at the front.
    const env = g.env, col = env.teinte(o.teinte || "--acc-aether"), s = 0.42, [fx, fz] = o.facing, q = o.id === "lumina" ? 0.25 : 1;   // (Lumina is not lit yet: a quarter of the light, like her node on the map)
    const Fv = [fx * s, 0, fz * s], Rv = [fz * s, 0, -fx * s];
    O(g.out, [o.x, 0.46, o.z], Rv, [0, 0.46, 0], Fv, X.LAQUE);
    O(g.cur.verre, [o.x, 1.4875, o.z], mul(Rv, 0.985), [0, 0.5625, 0], mul(Fv, 0.985), M(col, 0.03, KIND.LAQUE, 0.012));
    for (const [i, k] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const ex = o.x + Fv[0] * i + Rv[0] * k, ez = o.z + Fv[2] * i + Rv[2] * k; B(g.out, ex - 0.008, 0.925, ez - 0.008, ex + 0.008, 2.05, ez + 0.008, X.NOIR); }
    O(g.out, [o.x, 2.07, o.z], mul(Rv, 1.02), [0, 0.02, 0], mul(Fv, 1.02), X.NOIR);
    // The light of the case: a slit under the lid's front edge, inside the glass (not a plate: it shows only as a thin warm line, and its light is the spot's).
    const coin = (a, b) => [o.x + Rv[0] / s * a + Fv[0] / s * b, 2.047, o.z + Rv[2] / s * a + Fv[2] / s * b];
    qh(g.out, coin(-0.24, 0.2), coin(0.24, 0.2), coin(0.24, 0.25), coin(-0.24, 0.25), [0, -1, 0], lumiere(env.blanc("chaud"), 0.45 * q));
    for (const [a, b] of [[0, 0], [TAU / 4, 1]]) for (let i = 0; i < 48; i++) {
      const u = i / 48 * TAU, v = (i + 1) / 48 * TAU, r = 0.27;
      const P = t => b ? [o.x + Math.cos(t) * r * Math.cos(a), 1.48 + Math.sin(t) * r, o.z + Math.cos(t) * r * Math.sin(a)] : [o.x + Math.cos(t) * r, 1.48, o.z + Math.sin(t) * r];
      ligne(env.lignes, P(u), P(v), col, 0.9 * q);
    }
    cercleLignes(env.lignes, o.x, 1.48, o.z, 0.27, col, 0.5 * q);
    env.points.push(o.x, 1.48, o.z, col[0], col[1], col[2], 2.6 * q, 0.13);
    env.signes.push({ lines: [{ text: o.nom, family: env.polices.SERIF, size: 64 }, ...enDeux(o.sous || "").map(t => ({ text: t, family: env.polices.MONO, size: 22, weight: 500, spacing: "4px", alpha: 0.75 }))],
      center: [o.x + fx * (s + 0.012), 0.6, o.z + fz * (s + 0.012)], right: [fz, 0, -fx], h: 0.3, col: [1, 0.97, 0.95], k: 0.9, maxW: 2 * s - 0.08, salle: o.salle });
  },
};
CAT.panneau = {
  mural: true, dos: true,
  dessin(g, o) {
    // A dark board lit from a slim bar above it (the light baked from top to bottom), its name and a verb on its face.
    const env = g.env, col = o.teinte ? env.teinte(o.teinte) : env.teinte("--acc-aether"), half = o.l / 2, top = Math.min(3.15, g.hs - 0.62);
    g.b(-half, half, 0.85, top, 0, 0.06, X.NOIR_MAT, "bas,dos");
    g.qe([-half, 0.85, 0.061], [half, 0.85, 0.061], [half, top, 0.061], [-half, top, 0.061], [0, 0, 1], M([0.02, 0.019, 0.023], 0.7, KIND.LAQUE), 0.02, 0.5);
    const yb = top + 0.09, vb = 0.19;
    g.b(-half + 0.2, half - 0.2, yb, yb + 0.045, vb - 0.045, vb + 0.045, X.NOIR, "bas");
    g.q([-half + 0.2, yb - 0.001, vb - 0.035], [half - 0.2, yb - 0.001, vb - 0.035], [half - 0.2, yb - 0.001, vb + 0.035], [-half + 0.2, yb - 0.001, vb + 0.035], [0, -1, 0], lumiere(env.blanc("neutre"), 1.2));
    g.b(-0.02, 0.02, top, yb, 0.0, vb, X.NOIR, "bas");
    g.ligne([-half + 0.2, yb - 0.003, vb], [half - 0.2, yb - 0.003, vb], env.blanc("neutre"), 0.5);
    // The verb follows the board: under the name's two lines (their foot is at top - 0.73 m), and on a low board (Game Development: top 1.88 m) it comes down with them.
    const yv = Math.min(1.2, top - 0.88);
    g.ligne([-half, 0.86, 0.067], [half, 0.86, 0.067], col, 1.0); if (top - 1.0 > 1.0) g.ligne([-half, top - 1.0, 0.067], [half, top - 1.0, 0.067], col, 0.3);
    g.signe([{ text: o.nom, family: env.polices.SERIF, size: 72 }, { text: o.sous || "", family: env.polices.MONO, size: 22, weight: 500, spacing: "4px", alpha: 0.75 }], 0, top - 0.53, 0.07, 0.5, [1, 0.97, 0.95], 0.8);
    g.signe([{ text: mot("REGARDER"), family: env.polices.MONO, size: 22, weight: 500, spacing: "5px", alpha: 0.7 }], 0, yv, 0.07, 0.1, col, 1.3);
  },
};
CAT.cadre = {
  mural: true, dos: true,
  dessin(g, o) {
    // A black frame, a white mat, the empty window where the print will go, glass; its number and name under it.
    const env = g.env, w = 1.3, h = 0.9, y0 = 1.2, y1 = y0 + h;
    g.b(-w / 2 - 0.05, w / 2 + 0.05, y0 - 0.05, y1 + 0.05, 0, 0.03, X.NOIR, "bas,dos");
    g.q([-w / 2, y0, 0.031], [w / 2, y0, 0.031], [w / 2, y1, 0.031], [-w / 2, y1, 0.031], [0, 0, 1], X.CARTON);
    g.q([-w / 2 + 0.16, y0 + 0.14, 0.032], [w / 2 - 0.16, y0 + 0.14, 0.032], [w / 2 - 0.16, y1 - 0.14, 0.032], [-w / 2 + 0.16, y1 - 0.14, 0.032], [0, 0, 1], M([0.012, 0.011, 0.012], 0.6, KIND.LAQUE));
    g.q([-w / 2, y0, 0.04], [w / 2, y0, 0.04], [w / 2, y1, 0.04], [-w / 2, y1, 0.04], [0, 0, 1], M([1, 1, 1], 0.03, KIND.LAQUE, 0), "verre");
    g.signe([{ text: String(o.n ?? "").padStart(2, "0"), family: env.polices.MONO, size: 26, weight: 500, spacing: "4px", alpha: 0.7 }, { text: o.nom, family: env.polices.SERIF, size: 64 },
      { text: o.sous || "", family: env.polices.MONO, size: 20, weight: 500, spacing: "4px", alpha: 0.75 }], 0, 0.82, 0.04, 0.42, [1, 0.86, 0.82], 0.9);
  },
};
CAT.pc = {
  sol: 0.3, libre: true,
  dessin(g, o) {
    // The desk's computer: the screen on its neck, the keyboard (keys lit from under), the mouse on its pad, two speakers, the chair where the
    // visitor sits; Frame's page on the screen and its light on the sitter. The frame is the screen's: u to the visitor's right, v toward the chair.
    const env = g.env, jeux = env.teinte("--acc-games");
    if (!o.ecran || !o.assise) return;             // a computer the plan does not seat nor face: nothing to draw
    const { f, d, haut } = reperePc(o), C = [o.ecran.x, o.ecran.z];
    const nord = nomFace;
    const caisse = (O0, u0, u1, y0, y1, v0, v1, m, sans = "bas") => {
      const P = (u, v) => [O0[0] + d[0] * u - f[0] * v, O0[1] + d[1] * u - f[1] * v], a = P(u0, v0), b = P(u1, v1);
      const loc = { dos: [f[0], f[1]], face: [-f[0], -f[1]], g: [-d[0], -d[1]], d };
      const s = sans.split(/[ ,]+/).filter(Boolean).map(t => (loc[t] ? nord(Math.round(loc[t][0]), Math.round(loc[t][1])) : t)).join(" ");
      B(g.out, Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]), m, s);
    };
    const P = (u, y, v) => [C[0] + d[0] * u - f[0] * v, y, C[1] + d[1] * u - f[1] * v];
    caisse(C, -0.58, 0.58, 0.94, 1.56, -0.025, 0, X.NOIR, "bas,dos");                                      // the bezel
    caisse(C, -0.03, 0.03, 0.74, 0.98, -0.07, -0.01, X.NOIR); caisse(C, -0.12, 0.12, 0.74, 0.76, -0.12, 0.06, X.NOIR, "");  // neck and foot
    caisse(C, -0.28, 0.28, 0.74, 0.762, 0.13, 0.31, X.NOIR);                                               // keyboard
    for (let r = 0; r < 5; r++) qh(g.out, P(-0.27 + r * 0.108, 0.7625, 0.15), P(-0.27 + r * 0.108 + 0.1, 0.7625, 0.15), P(-0.27 + r * 0.108 + 0.1, 0.7625, 0.29), P(-0.27 + r * 0.108, 0.7625, 0.29), [0, 1, 0], lumiere(jeux, 0.9));
    caisse(C, 0.36, 0.71, 0.74, 0.744, 0.1, 0.34, X.TISSU); caisse(C, 0.5, 0.58, 0.744, 0.77, 0.18, 0.24, X.NOIR);        // the mouse on its pad
    for (const sp of haut) {                                                                                // the two speakers
      const u = (sp.x - C[0]) * d[0] + (sp.z - C[1]) * d[1];
      caisse(C, u - 0.07, u + 0.07, 0.74, 0.96, -0.2, -0.06, X.NOIR);
      qh(g.out, P(u - 0.06, 0.76, -0.059), P(u + 0.06, 0.76, -0.059), P(u + 0.06, 0.94, -0.059), P(u - 0.06, 0.94, -0.059), [-f[0], 0, -f[1]], X.TISSU);
    }
    const S = [o.x, o.z];                                                                                   // the chair: seat, back behind the sitter, column, star
    caisse(S, -0.24, 0.24, 0.42, 0.5, -0.25, 0.25, X.TISSU, ""); caisse(S, -0.24, 0.24, 0.5, 1.0, 0.24, 0.32, X.TISSU);
    CYL(g.out, S[0], S[1], 0.035, 0.06, 0.42, X.ACIER, 12);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; O(g.out, [S[0] + Math.cos(a) * 0.15, 0.04, S[1] + Math.sin(a) * 0.15], [Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], [0, 0.02, 0], [-Math.sin(a) * 0.022, 0, Math.cos(a) * 0.022], X.NOIR); }
    env.image({ id: "ecran", canvas: env.ecranFrame(), center: [o.ecran.x - f[0] * 0.015, o.ecran.y, o.ecran.z - f[1] * 0.015], right: [d[0], 0, d[1]], w: 1.08, h: 0.6075, k: 1.25, salle: o.salle });
    // The screen is the room's one lit point: it lights the one who sits (a little toward the floor, not the ceiling), the desk in front of it, and the wall behind it
    // (a soft pool around its back, as a lamp behind the bezel would: no plate on the wall).
    const verre = mix(jeux, [0.85, 0.95, 1], 0.45);
    env.lampe(o, "ecran", { type: "spot", p: [o.ecran.x - f[0] * 0.25, o.ecran.y - 0.05, o.ecran.z - f[1] * 0.25], dir: norme([-f[0], -0.32, -f[1]]), dedans: 30, bord: 66, I: 0.85, portee: 2.8, couleur: verre, importance: 0.6 });
    env.lampe(o, "ecran-plateau", { type: "point", dir: [0, -1, 0], p: [o.ecran.x - f[0] * 0.14, 0.9, o.ecran.z - f[1] * 0.14], I: 0.7, portee: 1.1, couleur: verre, importance: 0.55 });
    env.lampe(o, "ecran-dos", { type: "point", dir: [0, -1, 0], p: [o.ecran.x + f[0] * 0.2, o.ecran.y, o.ecran.z + f[1] * 0.2], I: 0.5, portee: 1.7, couleur: jeux, importance: 0.5 });
  },
};
CAT.maquette = { sol: 0, libre: true, dansLaTable: true, dessin() {} };       // the model is drawn with its table (the piece of furniture `table`)
CAT.cuves = {
  sol: 0, ref: "paillasse",
  dessin(g, o) {
    // The three trays on the bench (where bacsDe puts the ones the sound hears), the water still, their names on the bench's front.
    const env = g.env, s = env.salles.get(o.salle), noms = ["RÉVÉLATEUR", "ARRÊT", "FIXATEUR"].map(mot), y = o.hauteurTable, hu = 0.44, hv = Math.min(0.29, g.D / 2 - 0.08), e = 0.03;
    const bacs = bacsDe(o, s).map(b => ({ b, u: (b.x - g.cx) * g.R[0] + (b.z - g.cz) * g.R[1], v: (b.x - g.cx) * g.F[0] + (b.z - g.cz) * g.F[1] })).sort((a, b) => a.u - b.u);
    bacs.forEach(({ u, v }, i) => {
      g.at(u, v);
      g.b(u - hu, u + hu, y, y + 0.07, v - hv, v - hv + e, X.BAC, ""); g.b(u - hu, u + hu, y, y + 0.07, v + hv - e, v + hv, X.BAC, "");
      g.b(u - hu, u - hu + e, y, y + 0.07, v - hv + e, v + hv - e, X.BAC, ""); g.b(u + hu - e, u + hu, y, y + 0.07, v - hv + e, v + hv - e, X.BAC, "");
      g.b(u - hu + e, u + hu - e, y, y + 0.01, v - hv + e, v + hv - e, X.BAC, "bas");
      g.q([u - hu + e, y + 0.05, v - hv + e], [u + hu - e, y + 0.05, v - hv + e], [u + hu - e, y + 0.05, v + hv - e], [u - hu + e, y + 0.05, v + hv - e], [0, 1, 0], X.EAU, "verre");
      g.signe([{ text: noms[i], family: env.polices.MONO, size: 30, weight: 500, spacing: "6px" }], u, y - 0.18, g.D / 2 + 0.006, 0.09, env.teinte("--acc-photo"), 1.0);
    });
  },
};
CAT.livre = { sol: 0, libre: true, sansTriangles: true, dessin() {} };                                  // the book lives in livreDynamique (shelf, hand, lectern); its bay is cut in the shelves
CAT.pupitre = {
  sol: 0.4, libre: true, special: "devant-le-lecteur",
  dessin(g, o) {
    // A lectern: a foot plate, a stem, an inclined desk (high at the back, low toward the reader).
    const y0 = 0.98, y1 = 1.16, A = g.P(-0.32, y0, 0.24), Bq = g.P(0.32, y0, 0.24), Cc = g.P(0.32, y1, -0.26), D2 = g.P(-0.32, y1, -0.26);
    g.b(-0.28, 0.28, 0, 0.04, -0.3, 0.25, X.NOYER, "bas"); g.b(-0.1, 0.1, 0.04, 1.0, -0.1, 0.06, X.NOYER, "bas");
    qh(g.out, A, Bq, Cc, D2, g.V(0, 1, 0.34), X.NOYER);
    qh(g.out, g.P(-0.32, y0 - 0.03, 0.24), g.P(0.32, y0 - 0.03, 0.24), Bq, A, g.V(0, 0, 1), X.NOYER);
    qh(g.out, A, D2, g.P(-0.32, y1 - 0.03, -0.26), g.P(-0.32, y0 - 0.03, 0.24), g.V(-1, 0, 0), X.NOYER);
    qh(g.out, Bq, Cc, g.P(0.32, y1 - 0.03, -0.26), g.P(0.32, y0 - 0.03, 0.24), g.V(1, 0, 0), X.NOYER);
  },
};
for (const nom of ["rayons-sud", "rayons-nord", "rayons-ouest", "rayons-est", "rayonsO", "rayonsS", "rayonsN"]) CAT[nom] = CAT.rayons;

// ======================================================================================================================================
// construireObjets
// ======================================================================================================================================
const LIVRES = new WeakMap();   // ctx -> where the book and the lectern stand, for livreDynamique

const salleDeEnv = (env, x, z) => {
  let large = null;
  for (const s of env.salles.values()) {
    if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) return s;
    if (!large && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) large = s;
  }
  return large;
};
const chevauche = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

/**
 * Draws the objects of the plan into the cells `cible` gives.
 *  ctx = { batiment: { SALLES, MURS_DETAIL, DECOR, MEUBLES, OEUVRES, CARTE, MAQUETTE, GRAPHE (+ CLOISONS, ARRIVEES when it has them) }, lieu (optional: the heights),
 *          cible(x, z) -> { opaque, verre, salle, cellule }, lignes, points, signes, images, teinte(nom), token(nom), polices, palier }.
 *  Returns { lampes, obstacles, carte, maquette, livre, objets (one record per object: its box, its heading, its cells, its triangles), avertissements, compte }.
 */
export function construireObjets(ctx) {
  const bat = ctx.batiment, detail = (ctx.palier | 0) >= 2 ? 2 : 1;
  const res = { lampes: [], obstacles: [], carte: null, maquette: null, livre: null, objets: [], avertissements: [], compte: { triangles: 0, parGenre: {} } };
  const salles = new Map(bat.SALLES.map(s => [s.id, s]));
  const meubles = Object.fromEntries(Object.entries(bat.MEUBLES || {}).map(([n, r]) => [n, [...r]]));
  const MQ = bat.MAQUETTE || null;
  const hauteurDe = id => {
    const l = ctx.lieu && Array.isArray(ctx.lieu.salles) && ctx.lieu.salles.find(s => s.id === id);
    return (l && (l.H || l.h)) || (salles.get(id) || {}).h || 3;
  };
  const TOPS = { bureau: 0.74, table: MQ ? MQ.y : 0.92, etabli: 0.9, paillasse: 0.9, tour: 0.52 };
  const tonSol = { pierre: [0.2, 0.19, 0.17], beton: [0.2, 0.2, 0.21], brique: [0.28, 0.12, 0.09], chene: [0.3, 0.2, 0.12], carreaux: [0.3, 0.12, 0.1], terrazzo: [0.3, 0.29, 0.26], tapis: [0.1, 0.09, 0.1], gravier: [0.16, 0.15, 0.13], terre: [0.04, 0.045, 0.03] };
  const portes = (bat.GRAPHE && bat.GRAPHE.portes) || [];
  const pieces = [...bat.MURS_DETAIL, ...(bat.CLOISONS || []).map(k => ({ axe: k.axe, c: k.c, a: k.a, b: k.b, e: k.e, haut: 2.6, cloison: true }))];
  const env = {
    pieces, piecesEtLinteaux: [...pieces, ...portes.map(p => ({ axe: p.axe, c: p.c, a: p.a, b: p.b, e: p.e, haut: p.haut, linteau: true }))],
    salles, meubles, detail, polices: ctx.polices || { SERIF: "serif", MONO: "monospace", SANS: "sans-serif" }, cible: ctx.cible,
    lignes: ctx.lignes, points: ctx.points, signes: ctx.signes, images: ctx.images, CARTE: bat.CARTE, maquette: MQ,
    teinte: n => ctx.teinte(n), hauteurDe, horizon: HORIZON_BLEU, portes,
    hauteurMeuble: nom => TOPS[nom] ?? 0.9,
    blanc: nom => ({ neutre: [1, 0.97, 0.93], chaud: [1, 0.72, 0.42], froid: [0.7, 0.8, 1] }[nom] || [1, 1, 1]),
    teinteMaquette: s => (s.teinte ? ctx.teinte(s.teinte).map(v => 0.08 + v * 0.25) : (tonSol[s.sol] || [0.2, 0.2, 0.2]).map(v => v * 0.8)),
    image: im => ctx.images.push(im),
    ecranFrame: () => {
      let c = ecranCanvas(env.polices.SERIF, env.polices.MONO, env.polices.SANS, ctx.token("--acc-games"));
      const [rw, rh] = [1024, 576];            // at tier 1 the drawing halves every image once (moitie): 512 x 288, not 320 x 180
      try { const r = document.createElement("canvas"); r.width = rw; r.height = rh; r.getContext("2d").drawImage(c, 0, 0, rw, rh); c = r; } catch {}
      return c;
    },
    lampe: (o, nom, l) => res.lampes.push({ id: `${o.id}.${nom}`, salle: o.salle, appareil: null, etat: "toujours", origine: "objet", ...l }),
    ici: null, carte: null, liste: [],
    centreDe: (type, salle) => { const v = (bat.VERRIERES || []).find(q => q.type === type && q.salle === salle); return v ? [(v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2] : null; },
    versLePlusProche: (o, genres, max) => {
      let best = null;
      for (const p of env.liste) if (genres.includes(p.genre) && p.salle === o.salle && p !== o) { const dd = Math.hypot(p.x - o.x, p.z - o.z); if (dd < max && (!best || dd < best.d)) best = { d: dd, x: p.x, z: p.z }; }
      return best ? [best.x, best.z] : null;
    },
  };
  // Everything the plan puts: decor, then furniture, then works.
  const liste = env.liste;
  let n = 0;
  for (const d of bat.DECOR || []) liste.push({ ...d, source: "decor", genre: d.type, id: d.id || `${d.salle}.${d.type}.${n++}`, w: d.w ?? 1, d: d.d ?? 1, h: d.h ?? 1, bloque: !!d.bloque });   // (every field of the plan's decor: texte, lettres_cm, ferme, y_dossier_deg...)
  for (const [nom, r] of Object.entries(meubles)) {
    const x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2, s = salleDeEnv(env, x, z);
    liste.push({ source: "meuble", genre: /^rayons/.test(nom) ? "rayons" : nom, id: nom, salle: s ? s.id : null, x, z, w: r[2] - r[0], d: r[3] - r[1], h: 0, rect: r, bloque: true });
  }
  for (const o of bat.OEUVRES || []) liste.push({ ...o, source: "oeuvre", genre: o.type, id: o.id, w: 0, d: 0, h: 0 });
  const parSalle = {};
  for (const o of liste) if (o.genre === "inscription") o.rang = parSalle[o.salle] = (parSalle[o.salle] || 0) + 1;
  const plaque = liste.find(o => o.genre === "plaque"), sp = plaque && salles.get(plaque.salle);
  if (sp) env.ici = [(sp.x0 + sp.x1) / 2, (sp.z0 + sp.z1) / 2];
  const ordre = ["decor", "meuble", "oeuvre"];
  liste.sort((a, b) => ordre.indexOf(a.source) - ordre.indexOf(b.source));

  const enregistrer = (rec, o, g, spec) => {
    res.objets.push(rec); res.compte.triangles += rec.tris;
    res.compte.parGenre[o.genre] = (res.compte.parGenre[o.genre] || 0) + rec.tris;
    if (g) pied(res, g, o, spec, rec);
  };
  for (const o of liste) {
    if (!o.salle || !salles.has(o.salle)) { res.avertissements.push(`${o.id} : salle inconnue (${o.salle})`); continue; }
    const spec = CAT[o.genre];
    if (!spec) { res.avertissements.push(`${o.id} : genre « ${o.genre} » inconnu, une boite en laque`); boiteInconnue(env, o, enregistrer); continue; }
    if (spec.lotA || spec.dansLaTable) { res.objets.push({ id: o.id, genre: o.genre, source: o.source, salle: o.salle, tris: 0, delegue: spec.lotA ? "lot A" : "table" }); continue; }
    const ref = spec.ref && liste.find(p => p.genre === spec.ref && p.salle === o.salle);
    if (spec.ref && !ref) { res.avertissements.push(`${o.id} : pas de ${spec.ref} dans sa salle`); continue; }
    préparer(env, o, spec);
    const cadre = orienter(env, ref || o, ref ? CAT[spec.ref] : spec);
    if (spec.appui) appuyer(env, o, cadre, spec.appui);
    const g = new Graphe(env, o, ref ? { ...cadre, cx: ref.x, cz: ref.z, dos: false } : { ...cadre, dos: !!spec.dos });
    try {
      complements(env, o, g);
      spec.dessin(g, o);
    } catch (e) {                                  // one object that does not draw must not take the place down: its triangles so far stay, the rest is said
      res.avertissements.push(`${o.id} : erreur de dessin (${String(e && e.message).slice(0, 120)})`);
    }
    enregistrer(finir(g, o, spec), o, g, spec);
  }
  res.carte = env.carte;
  res.bras = env.bras || null;
  res.maquette = MQ ? { ...MQ } : null;
  titres(env, ctx, res);
  res.livre = livreDe(res, liste);
  LIVRES.set(ctx, res.livre);
  res.livreDynamique = (sortie, etat, cam, oeil, t, calme) => livreDynamique(sortie, etat, cam, oeil, ctx, t, calme);     // the same, bound to this build
  return res;
}

/** An object that leans on a piece of furniture (a ladder on shelves): its back plane moves to the front of that furniture, 5 mm off, when it is within 0.35 m of it. */
function appuyer(env, o, cadre, genre) {
  const { F, D } = cadre, horiz = F[1] !== 0, sens = horiz ? F[1] : F[0];
  const dos = [cadre.cx - F[0] * D / 2, cadre.cz - F[1] * D / 2], cur = horiz ? dos[1] : dos[0], le_long = horiz ? dos[0] : dos[1];
  for (const m of env.liste) {
    if (m.source !== "meuble" || m.genre !== genre) continue;
    const r = m.rect, lo = horiz ? r[0] : r[1], hi = horiz ? r[2] : r[3];
    if (le_long < lo - 0.05 || le_long > hi + 0.05) continue;
    const face = horiz ? (sens < 0 ? r[1] : r[3]) : (sens < 0 ? r[0] : r[2]);        // the face of the furniture that looks toward F
    const d = (cur - face) * sens;                                                      // > 0: the back is in front of the face; < 0: inside the furniture
    if (d > -0.35 && d < 0.35) { const decale = 0.005 - d; cadre.cx += F[0] * decale; cadre.cz += F[1] * decale; return; }
  }
}

/** What the drawing of an object needs beyond the plan's numbers: the surface it stands on, its material, its heading. */
function préparer(env, o, spec) {
  o.y0 = o.y ?? 0;
  if (o.source === "decor" && ["carnet", "etabli-objets", "feuille"].includes(o.genre)) o.y0 = dessusDe(env, o.x, o.z);
  o.hauteurTable = env.hauteurMeuble(o.genre === "cuves" ? "paillasse" : o.genre);
  if (o.genre === "feuille") o.yFeuille = o.y0 + 0.03;
  if (o.genre === "banc") {
    const s = env.salles.get(o.salle);
    o.matiereBanc = o.matiere || (s.genre === "exterieur" ? (s.sol === "terre" ? "fer" : "pierre") : { chene: "chene", beton: "beton", brique: "brique" }[s.sol] || "pierre");
  }
  if (o.genre === "inscription") {
    const grand = o.h >= 1.5, H = env.hauteurDe(o.salle);
    let y0 = grand ? Math.min(4.6, H - 0.6 - o.h) : 1.6;
    if (!grand) for (const p of env.portes) {
      const sur = p.axe === "h" ? Math.abs(p.c - o.z) < 0.6 && chevauche(p.a, p.b, o.x - o.w / 2, o.x + o.w / 2) > 0 : Math.abs(p.c - o.x) < 0.6 && chevauche(p.a, p.b, o.z - o.d / 2, o.z + o.d / 2) > 0;
      if (sur) y0 = Math.max(y0, p.haut + 0.3);
    }
    o.yTexte = o.y ?? y0;
  }
  if (o.genre === "panneau" || o.genre === "cadre") {            // a work on a wall: the plan gives its normal and its length; the board is 6 cm, the frame 4.5 cm deep
    const n = [o.nx || 0, o.nz || 0];
    o.cap = n; o.w = n[1] !== 0 ? o.l : 0.06; o.d = n[1] !== 0 ? 0.06 : o.l;
  }
  if (o.genre === "vitrine") {
    const c = o.face || (() => { const s = env.salles.get(o.salle); return [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]; })();
    const dx = c[0] - o.x, dz = c[1] - o.z, l = Math.hypot(dx, dz) || 1;
    o.facing = [dx / l, dz / l];
  }
  if (o.genre === "pc") o.cap = [-reperePc(o).f[0], -reperePc(o).f[1]];
}

/** What needs the frame: the bay of the book in the shelves, the galleries over them, the free edges and the supports of a gallery. */
function complements(env, o, g) {
  const local = (x, z) => [(x - g.cx) * g.R[0] + (z - g.cz) * g.R[1], (x - g.cx) * g.F[0] + (z - g.cz) * g.F[1]];
  if (o.genre === "rayons") {
    const livre = env.liste.find(p => p.genre === "livre" && p.salle === o.salle && p.x >= o.rect[0] - 0.01 && p.x <= o.rect[2] + 0.01 && p.z >= o.rect[1] - 0.01 && p.z <= o.rect[3] + 0.01);
    if (livre) o.breche = { u: local(livre.x, livre.z)[0], haut: livre.y ?? 1.36 };
    o.galeries = [];
    for (const gal of env.liste) {
      if (gal.genre !== "galerie-haute" || gal.salle !== o.salle) continue;
      const gx0 = gal.x - gal.w / 2, gx1 = gal.x + gal.w / 2, gz0 = gal.z - gal.d / 2, gz1 = gal.z + gal.d / 2;
      if (chevauche(gx0, gx1, o.rect[0], o.rect[2]) <= 0.01 || chevauche(gz0, gz1, o.rect[1], o.rect[3]) <= 0.01) continue;
      const us = [[Math.max(gx0, o.rect[0]), Math.max(gz0, o.rect[1])], [Math.min(gx1, o.rect[2]), Math.min(gz1, o.rect[3])]].map(([x, z]) => local(x, z)[0]);
      o.galeries.push({ u0: Math.min(...us), u1: Math.max(...us), y1: gal.h + 0.16 });
    }
  }
  if (o.genre === "galerie-haute") {
    const lib = [], dehors = { g: [-g.R[0], -g.R[1]], d: g.R, dos: [-g.F[0], -g.F[1]], face: g.F };
    const demi = { g: g.L / 2, d: g.L / 2, dos: g.D / 2, face: g.D / 2 };
    for (const nom of ["g", "d", "dos", "face"]) {          // a side is free when, along most of it, neither a wall (a door's lintel included) nor another gallery is next to it
      const n = dehors[nom], long = nom === "g" || nom === "d" ? g.D : g.L, t = [-g.R[0], -g.R[1]];
      const along = nom === "g" || nom === "d" ? g.F : g.R;
      let pris = 0;
      for (let i = 0; i < 5; i++) {
        const s = (i - 2) / 2 * (long / 2 - 0.05), mx = g.cx + n[0] * demi[nom] + along[0] * s, mz = g.cz + n[1] * demi[nom] + along[1] * s;
        const mur = murDerriere(env, mx, mz, [-n[0], -n[1]], -0.1, 0.35, true);
        const voisine = env.liste.some(p => p !== o && p.genre === "galerie-haute" && p.salle === o.salle && Math.abs(p.x - (mx + n[0] * 0.05)) < p.w / 2 + 0.001 && Math.abs(p.z - (mz + n[1] * 0.05)) < p.d / 2 + 0.001);
        if (mur || voisine) pris++;
      }
      void t;
      if (pris < 3) lib.push(nom);
    }
    o.bordsLibres = lib;
    o.supports = Math.min(g.L, g.D) > 2 ? "colonnes" : "consoles";
  }
}

function boiteInconnue(env, o, enregistrer) {
  const g = new Graphe(env, o, { F: [0, 1], R: [1, 0], L: o.w || 0.5, D: o.d || 0.5, cx: o.x, cz: o.z, mur: null, dos: false });
  g.b(-g.L / 2, g.L / 2, 0, o.h || 0.5, -g.D / 2, g.D / 2, X.LAQUE, "bas");
  const rec = finir(g, o, {});
  rec.genrePlan = o.genre; rec.genre = "inconnu";
  enregistrer(rec, { ...o, genre: "inconnu" }, null, {});
}

/** The record of an object once drawn: the box of its vertices, its triangles, its cells. */
function finir(g, o, spec) {
  let tris = 0; const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const [arr, n0] of g.depart) {
    tris += (arr.length - n0) / 36;
    for (let i = n0; i < arr.length; i += 12) {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (z < bb[2]) bb[2] = z;
      if (x > bb[3]) bb[3] = x; if (y > bb[4]) bb[4] = y; if (z > bb[5]) bb[5] = z;
    }
  }
  const dos = g.dos ? [g.F[0] * g.D / 2, g.F[1] * g.D / 2] : [0, 0];
  return {
    id: o.id, genre: o.genre, source: o.source, salle: o.salle, tris: Math.round(tris), boite: tris ? bb.map(r6) : null,
    cadre: { cx: r6(g.cx + dos[0]), cz: r6(g.cz + dos[1]), F: g.F, L: r6(g.L), D: r6(g.D) }, mural: !!spec.mural, sansTriangles: !!spec.sansTriangles, deborde: spec.deborde || 0, h: o.h,
    plan: o.source === "decor" ? [r6(o.x - o.w / 2), r6(o.z - o.d / 2), r6(o.x + o.w / 2), r6(o.z + o.d / 2)] : o.source === "meuble" ? o.rect.map(r6) : null,
    cellules: g.touche,
  };
}

/** The footprint of an object on the floor: an obstacle when it stands; `bloque` when it stops the walk. */
function pied(res, g, o, spec, rec) {
  const k = spec.sol ?? 0;
  if (!k || !rec.tris) return;
  const bloque = !spec.nonBloquant && !!(o.bloque || spec.bloque && o.source !== "decor");
  const c = rec.cadre, horiz = c.F[1] !== 0, hx = (horiz ? c.L : c.D) / 2, hz = (horiz ? c.D : c.L) / 2;
  let ob;
  if (spec.rondEmpreinte) ob = { type: "rond", cx: o.x, cz: o.z, hx: spec.rondEmpreinte, hz: spec.rondEmpreinte };
  else if (spec.rond) ob = { type: "rond", cx: o.x, cz: o.z, hx: Math.max(o.w, o.d) / 2, hz: Math.max(o.w, o.d) / 2 };
  else if (o.genre === "vitrine") ob = { type: "rond", cx: o.x, cz: o.z, hx: 0.56, hz: 0.56 };
  else if (o.source === "oeuvre") { const r = Math.max(0.3, o.r || 0.4); ob = { type: "rond", cx: o.x, cz: o.z, hx: r, hz: r }; }
  else if (o.source === "meuble") ob = { type: "rect", cx: o.x, cz: o.z, hx: o.w / 2, hz: o.d / 2 };
  else ob = { type: "rect", cx: c.cx, cz: c.cz, hx, hz };
  res.obstacles.push({ salle: o.salle, ...ob, cx: r6(ob.cx), cz: r6(ob.cz), k, id: o.id, genre: o.genre, bloque });
}

/** A room's name, discreet, on the wall it is seen from at arrival: only the rooms that have a page and are not the entrance. */
function titres(env, ctx, res) {
  const bat = ctx.batiment;
  const nommees = new Set(env.liste.filter(o => o.genre === "inscription" && Array.isArray(o.texte)).map(o => String(o.texte[0]).toLowerCase()));
  for (const s of bat.SALLES) {
    if (s.genre !== "contenu" || !s.page || s.page === "index.html") continue;
    if ([s.nom, s.court].some(n => n && nommees.has(String(n).toLowerCase()))) continue;       // the plan engraves this room's name itself (an inscription with its words)
    const mur = murDArrivee(env, bat, s);
    if (mur) env.signes.push(titreDeSalle(s, mur, env.polices, ctx.teinte));
  }
}
function murDArrivee(env, bat, s) {
  // From the arrival (when the plan says it), or from the middle of the room's first door looking across the room.
  let ax, az, dx, dz;
  const a = bat.ARRIVEES && bat.ARRIVEES[s.id];
  if (a) { ax = a.x; az = a.z; dx = -Math.sin(a.cap); dz = -Math.cos(a.cap); }
  else {
    const p = env.portes.find(q => q.de === s.id || q.vers === s.id);
    if (!p) return null;
    const entrant = p.vers === s.id ? [p.nx, p.nz] : [-p.nx, -p.nz];
    ax = p.mx + entrant[0] * 0.9; az = p.mz + entrant[1] * 0.9; dx = entrant[0]; dz = entrant[1];
  }
  let t = Infinity, nx = 0, nz = 0;
  const essai = (u, nu, valeur) => { if (Math.abs(u) > 1e-9) { const k = (valeur - (nu ? az : ax)) / u; if (k > 0 && k < t) { t = k; nx = nu ? 0 : -Math.sign(u); nz = nu ? -Math.sign(u) : 0; } } };
  essai(dx, 0, dx > 0 ? s.x1 : s.x0); essai(dz, 1, dz > 0 ? s.z1 : s.z0);
  if (!Number.isFinite(t)) return null;
  const hx = ax + dx * t, hz = az + dz * t, F = [nx, nz];
  const m = murDerriere(env, hx - nx * 0.02, hz - nz * 0.02, F, -1.1, 0.6, true);
  if (!m) return null;
  const porte = m.piece.linteau ? m.piece : null, H = env.hauteurDe(s.id);
  return { x: nx ? m.face : hx, z: nz ? m.face : hz, nx, nz, y: porte ? Math.min(porte.haut + 0.5, H - 0.4) : Math.min(2.6, H - 0.5) };
}

function livreDe(res, liste) {
  const livre = liste.find(o => o.genre === "livre"), pup = liste.find(o => o.genre === "pupitre");
  const rec = id => res.objets.find(r => r.id === id);
  const rayons = livre && liste.find(o => o.genre === "rayons" && livre.x >= o.rect[0] - 0.01 && livre.x <= o.rect[2] + 0.01 && livre.z >= o.rect[1] - 0.01 && livre.z <= o.rect[3] + 0.01);
  const rr = rayons && rec(rayons.id), rp = pup && rec(pup.id);
  return {
    livre: livre ? { x: livre.x, y: livre.y ?? 1.36, z: livre.z, salle: livre.salle, F: rr ? rr.cadre.F : [0, -1] } : null,
    pupitre: pup ? { x: pup.x, z: pup.z, salle: pup.salle, F: rp ? rp.cadre.F : [1, 0] } : null,
  };
}

/**
 * The book for this frame: its vertices are appended to `sortie`, and the points that move are returned (flat, 8 floats each: x y z r g b a taille).
 * etat.livre: "etagere" | "pupitre" | "main"; cam: { yaw, pitch }; oeil: [x, y, z]; ctx: the one construireObjets was given; `calme`: no pulse.
 */
export function livreDynamique(sortie, etat, cam, oeil, ctx, t = 0, calme = false) {
  const L = LIVRES.get(ctx), points = [];
  if (!L || !L.livre || !etat) return points;
  const lin = ctx.teinte("--acc-writing"), { livre, pupitre } = L, lum = (c, e) => M(c, 1, KIND.LUMIERE, e);
  if (etat.livre === "etagere") {
    // Standing on its shelf, spine toward the room, a line of light on it (the book that waits).
    const [fx, fz] = livre.F, rx = fz, rz = -fx, y = livre.y, P = (u, yy, v) => [livre.x + rx * u + fx * v, yy, livre.z + rz * u + fz * v];
    const a = P(-0.035, y, -0.12), b = P(0.035, y + 0.26, 0.07);
    B(sortie, Math.min(a[0], b[0]), y, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y + 0.26, Math.max(a[2], b[2]), COUV, "");
    qh(sortie, P(-0.03, y + 0.02, 0.071), P(0.03, y + 0.02, 0.071), P(0.03, y + 0.24, 0.071), P(-0.03, y + 0.24, 0.071), [fx, 0, fz], lum(lin, 0.9 + (calme ? 0 : 0.35 * Math.sin(t * 2.4))));
    const p = P(0, y + 0.13, 0.1); points.push(p[0], p[1], p[2], lin[0], lin[1], lin[2], 0.9 + (calme ? 0 : 0.4 * Math.sin(t * 2.4)), 0.16);
  } else if (etat.livre === "pupitre" && pupitre) {
    const [fx, fz] = pupitre.F, rx = fz, rz = -fx, P = (u, y, v) => [pupitre.x + rx * u + fx * v, y, pupitre.z + rz * u + fz * v];
    const p = (u, side) => P(side * 0.27, 0.995 + u * 0.144 + 0.012, 0.2 - u * 0.4), m = u => P(0, 0.995 + u * 0.144 + 0.004, 0.2 - u * 0.4), n = [fx * 0.3, 0.95, fz * 0.3];
    qh(sortie, p(0, -1), m(0), m(1), p(1, -1), n, PAGES); qh(sortie, m(0), p(0, 1), p(1, 1), m(1), n, PAGES);
    const q = (u, side) => P(side * 0.29, 0.99 + u * 0.155 + 0.006, 0.215 - u * 0.43);
    qh(sortie, q(0, -1), q(0, 1), q(1, 1), q(1, -1), n, COUV);
    points.push(pupitre.x, 1.2, pupitre.z, 1, 0.95, 0.9, 0.25, 0.6);
  } else if (etat.livre === "main") {
    const ch = Math.cos(cam.pitch), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch);
    const f = [-sy * ch, sp, -cy * ch], r = [cy, 0, -sy], u = cross(r, f);
    const c = [0, 1, 2].map(i => oeil[i] + f[i] * 0.5 + r[i] * 0.27 - u[i] * 0.21);
    const tilt = 0.35, ax = r.map((v, i) => (v * Math.cos(tilt) + u[i] * Math.sin(tilt)) * 0.05), ay = u.map((v, i) => (v * Math.cos(tilt) - r[i] * Math.sin(tilt)) * 0.07), az = f.map(v => v * 0.015);
    O(sortie, c, ax, ay, az, COUV);
    O(sortie, [c[0] - f[0] * 0.019, c[1] - f[1] * 0.019, c[2] - f[2] * 0.019], ax.map(v => v * 0.82), ay.map(v => v * 0.82), az.map(v => v * 0.08), lum(lin, 0.5));
  }
  return points;
}
