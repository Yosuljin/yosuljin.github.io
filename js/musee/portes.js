// The doors of the museum, built from ONE description: the rooms, the whole walls and the five doors. Pure: no DOM, no GL,
// nothing imported but the geometry helpers (also pure), so Node can play it. It is the description of TODAY's doors (the plan the museum has now: the hall in the middle and
// five doors from it); a door may also say the room it leaves (`de`, the hall when unsaid) and so join any two rooms: the walls of a
// plan are worked out by plan-derive.js, and this builder remains the check that draws today's by hand (D170 (d) 293). With the default
// hole (2.0 m) it gives, number for number, the MURS and PORTES of batiment.js as they are today; with a wider hole the
// four side doors widen and Aether's keeps its 4.0 m. Units are metres, x to the east, z to the south.

import { quad, box, line, frameLines } from "./geometrie.js?v=20261103-r1";

export const TROU_DEFAUT = 2.0;       // the width of the four side doors
export const LARGEUR_AETHER = 4.0;    // Aether's door keeps its own width whatever the hole
export const EPAISSEUR_MUR = 0.3;     // the walls' thickness (batiment.js EPAISSEUR)
export const RAYON_CORPS = 0.32;      // what stops the walk against a wall (marche.js RAYON)
export const PROFONDEUR_CHEMIN = 0.9; // how far from a door's middle its two way-points are (almas.js)

// The description. `salles`: the floors (x0..x1, z0..z1); `murs`: the whole walls as centre lines [x0, z0, x1, z1], from
// the lower end to the higher one, a door cuts them where it stands; `portes`: each door, between the hall and `vers`,
// by its middle (`largeur` when it is not the hole's).
export const DESCRIPTION = {
  hall: "hall",
  salles: [
    { id: "hall", x0: -8, x1: 8, z0: 0, z1: 12 },
    { id: "aether", x0: -12, x1: 12, z0: -22, z1: 0 },
    { id: "jeux", x0: 8, x1: 17, z0: 0, z1: 6.2 },
    { id: "mondes", x0: 8, x1: 17, z0: 6.2, z1: 13 },
    { id: "photographie", x0: -17, x1: -8, z0: 0, z1: 6.2 },
    { id: "ecriture", x0: -17, x1: -8, z0: 6.2, z1: 13 },
  ],
  murs: [
    [-8, 12, 8, 12],                                                    // the hall's south wall, whole
    [8, 0, 8, 13], [-8, 0, -8, 13],                                     // east and west of the hall: two doors on each
    [-12, 0, 12, 0],                                                    // between the hall and Aether
    [-12, 0, -12, -22], [12, 0, 12, -22], [-12, -22, 12, -22],          // Aether's three other walls
    [12, 0, 17, 0], [17, 0, 17, 13], [8, 6.2, 17, 6.2], [8, 13, 17, 13],    // Game Development and Mondes
    [-17, 0, -12, 0], [-17, 0, -17, 13], [-17, 6.2, -8, 6.2], [-17, 13, -8, 13],   // Photographie and Ecriture
  ],
  portes: [
    { id: "aether", vers: "aether", centre: [0, 0], largeur: LARGEUR_AETHER },
    { id: "jeux", vers: "jeux", centre: [8, 3.1] },
    { id: "mondes", vers: "mondes", centre: [8, 9.6] },
    { id: "photographie", vers: "photographie", centre: [-8, 3.1] },
    { id: "ecriture", vers: "ecriture", centre: [-8, 9.6] },
  ],
};

// The description is frozen all the way down: a consumer that changes DESCRIPTION.salles would change the default of
// every later construirePortes.
const figer = o => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(figer); } return o; };
figer(DESCRIPTION);

const EPS = 1e-9;

/**
 * The two way-points of a door, a step before and after it: { hall: [x, z], salle: [x, z] }, at 0.9 m from its middle.
 * `normale` [nx, nz] is the direction from the hall into the room; unsaid, the museum's rule (the hall is in the middle):
 * a door in a wall along x opens to the north, a door in a wall along z opens away from x = 0.
 */
export function cheminPorte(p, normale) {
  const mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
  const [nx, nz] = normale || (p.z0 === p.z1 ? [0, -1] : [Math.sign(mx), 0]);
  return { hall: [mx - nx * PROFONDEUR_CHEMIN, mz - nz * PROFONDEUR_CHEMIN], salle: [mx + nx * PROFONDEUR_CHEMIN, mz + nz * PROFONDEUR_CHEMIN] };
}

/** The free width of a door for the walking body: its hole minus, on each side, the wall's half thickness and the body's radius. */
export function passageLibre(p, epaisseur = EPAISSEUR_MUR, rayon = RAYON_CORPS) {
  return Math.hypot(p.x1 - p.x0, p.z1 - p.z0) - 2 * (rayon + epaisseur / 2);
}

/**
 * The walls cut by the doors, and the doors: { MURS, PORTES } in the shapes of batiment.js. `trou` is the width of the
 * four side doors; a door that says its `largeur` keeps it (Aether's, 4.0). A door that stands on no wall throws.
 */
export function construirePortes({ salles = DESCRIPTION.salles, murs = DESCRIPTION.murs, trou = TROU_DEFAUT, portes = DESCRIPTION.portes, hall = DESCRIPTION.hall } = {}) {
  if (!(trou > 0)) throw new Error("construirePortes: trou must be positive");
  const salle = id => { const s = salles.find(e => e.id === id); if (!s) throw new Error(`construirePortes: unknown room ${id}`); return s; };
  const milieu = (a, b) => (a + b) / 2;
  const maison = salle(hall);
  const posees = portes.map(d => {
    const largeur = d.largeur || trou, [cx, cz] = d.centre;
    return { d, largeur, cx, cz, lo: 0, hi: 0, mur: -1, horizontal: false, vers: salle(d.vers), de: d.de ? salle(d.de) : maison };
  });
  const MURS = [];
  murs.forEach((m, i) => {
    const [x0, z0, x1, z1] = m, horizontal = z0 === z1, vertical = x0 === x1;
    if (!horizontal && !vertical) { MURS.push([x0, z0, x1, z1]); return; }
    const debut = horizontal ? x0 : z0, fin = horizontal ? x1 : z1, ligne = horizontal ? z0 : x0;
    const ici = posees.filter(p => {
      const a = horizontal ? p.cx : p.cz, c = horizontal ? p.cz : p.cx;
      return Math.abs(c - ligne) < EPS && a - p.largeur / 2 > debut - EPS && a + p.largeur / 2 < fin + EPS && a > debut + EPS && a < fin - EPS;
    });
    for (const p of ici) {
      if (p.mur >= 0) throw new Error(`construirePortes: door ${p.d.id} stands on two walls`);
      const a = horizontal ? p.cx : p.cz;
      p.mur = i; p.horizontal = horizontal; p.lo = a - p.largeur / 2; p.hi = a + p.largeur / 2;
    }
    if (!ici.length) { MURS.push([x0, z0, x1, z1]); return; }      // a wall without a door stays as it is, whichever way it runs
    if (!(fin > debut)) throw new Error("construirePortes: a wall with a door runs from its lower end to its higher one");
    ici.sort((p, q) => p.lo - q.lo);
    const piece = (a, b) => MURS.push(horizontal ? [a, ligne, b, ligne] : [ligne, a, ligne, b]);
    let curseur = debut;
    for (const p of ici) {
      if (p.lo < curseur - EPS) throw new Error(`construirePortes: door ${p.d.id} overlaps the one before it on the same wall`);
      if (p.lo > curseur + EPS) piece(curseur, p.lo);
      curseur = p.hi;
    }
    if (fin > curseur + EPS) piece(curseur, fin);
  });
  const PORTES = posees.map(p => {
    if (p.mur < 0) throw new Error(`construirePortes: door ${p.d.id} stands on no wall`);
    const horizontal = p.horizontal;
    const x0 = horizontal ? p.lo : p.cx, x1 = horizontal ? p.hi : p.cx, z0 = horizontal ? p.cz : p.lo, z1 = horizontal ? p.cz : p.hi;
    // The direction from the room the door leaves (the hall unless the door says) into the room it leads to, across the wall.
    const normale = horizontal
      ? [0, Math.sign(milieu(p.vers.z0, p.vers.z1) - milieu(p.de.z0, p.de.z1))]
      : [Math.sign(milieu(p.vers.x0, p.vers.x1) - milieu(p.de.x0, p.de.x1)), 0];
    const porte = { id: p.d.id, vers: p.d.vers, x0, z0, x1, z1, ouverte: true };
    return { ...porte, ...cheminPorte(porte, normale) };
  });
  return { MURS, PORTES };
}

// ---------- The doors that are only drawn (step 4, lot A, D170 (d) 260) ----------
// A door that does not open (a maintenance door, a cupboard left ajar) and the glass door of the hall are DECOR of the plan, not doors of the
// graph: they stop the walk like a wall (the plan says `ferme` / `bloque`) and are drawn here, by their box. Each function takes a context
// `c` = { solid, glass, lines, verre? } (the arrays of rendu.js; `verre(a, b, c, d, n)` puts a pane of window glass, else a plain pane goes in
// `glass`), the decor `d` of the plan ({ x, z, w, d, h, y? }) and, for what hangs on a wall, `n` = [nx, nz], the axis from the wall into the room.

/** The materials of the doors and of the small things of the building (linear colours of the dark museum). */
export const MATIERES = {
  PIERRE: [0.15, 0.135, 0.14], BRONZE: [0.34, 0.2, 0.08], LAITON: [0.55, 0.42, 0.17], FER: [0.045, 0.045, 0.055], FONTE: [0.055, 0.052, 0.062],
  ZINC: [0.2, 0.22, 0.245], PORCELAINE: [0.52, 0.5, 0.46], GRIS_VERT: [0.085, 0.125, 0.105], CHENE: [0.1, 0.07, 0.05], VITRE: [0.36, 0.5, 0.95],
};

/** A frame for what stands on a wall: u runs along the wall (0 at the middle of the box), v from the wall's face into the room, y up. */
export function reperer(d, n) {
  const [nx, nz] = n, versZ = nx !== 0;                       // the wall runs along z when the room is reached along x
  const epais = versZ ? d.w : d.d, face = versZ ? d.x - nx * epais / 2 : d.z - nz * epais / 2, milieu = versZ ? d.z : d.x;
  const pos = (u, v) => (versZ ? [face + nx * v, milieu + u] : [milieu + u, face + nz * v]);
  const bloc = (out, u0, u1, v0, v1, y0, y1, col, e = 0) => {
    const [xa, za] = pos(u0, v0), [xb, zb] = pos(u1, v1);
    box(out, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), col, e);
  };
  return { epais, longueur: versZ ? d.d : d.w, pos, bloc };
}
const aPlat = (c, a, b, cc, dd, n) => (c.verre ? c.verre(a, b, cc, dd, n) : quad(c.glass, a, b, cc, dd, n, MATIERES.VITRE, 0.5));

/** A door of painted steel in its frame, shut: a leaf, a brass handle, a lit edge. `n` = from the wall into the room. */
export function dessinerPorteFermee(c, d, n) {
  const r = reperer(d, n), m = MATIERES, L = r.longueur / 2, p = r.epais, h = d.h, y0 = Number.isFinite(d.y) ? d.y : 0;
  r.bloc(c.solid, -L - 0.06, -L, 0, p + 0.02, y0, y0 + h + 0.06, m.FER);                 // the two jambs and the lintel
  r.bloc(c.solid, L, L + 0.06, 0, p + 0.02, y0, y0 + h + 0.06, m.FER);
  r.bloc(c.solid, -L, L, 0, p + 0.02, y0 + h, y0 + h + 0.06, m.FER);
  r.bloc(c.solid, -L, L, 0, p, y0, y0 + h, m.GRIS_VERT);                                  // the leaf
  r.bloc(c.solid, L - 0.2, L - 0.1, p, p + 0.04, y0 + 0.92, y0 + 0.98, m.LAITON, 0.15);  // the handle
  const [xa, za] = r.pos(-L, p + 0.005), [xb, zb] = r.pos(L, p + 0.005);
  line(c.lines, [xa, y0 + 0.03, za], [xb, y0 + 0.03, zb], m.GRIS_VERT.map(v => v * 3), 0.25);
  line(c.lines, [xa, y0 + h - 0.02, za], [xb, y0 + h - 0.02, zb], m.GRIS_VERT.map(v => v * 3), 0.2);
}

/** A cupboard in the wall, its two leaves left ajar: they open into the room by d.w (20 cm), a seam of light shows between them. */
export function dessinerPlacard(c, d, n) {
  const r = reperer(d, n), m = MATIERES, L = r.longueur / 2, p = r.epais, h = d.h, y0 = Number.isFinite(d.y) ? d.y : 0;
  const vant = L, ouverture = Math.min(p - 0.015, vant * 0.9), reste = Math.sqrt(Math.max(vant * vant - ouverture * ouverture, 0));
  r.bloc(c.solid, -L, L, 0, 0.02, y0, y0 + h, [0.012, 0.011, 0.014]);                     // the dark back of the recess
  for (const s of [-1, 1]) {                                                              // a leaf hinged on each side, free edge `ouverture` out
    const a = r.pos(s * L, 0), b = r.pos(s * (L - reste), ouverture), t = 0.015, ux = b[0] - a[0], uz = b[1] - a[1], len = Math.hypot(ux, uz) || 1;
    const nx = -uz / len * t, nz = ux / len * t;                                          // the leaf's thickness, across it
    const centre = [(a[0] + b[0]) / 2, y0 + h / 2, (a[1] + b[1]) / 2];
    const P = (i, j, k) => [centre[0] + ux / 2 * i + nx * k, centre[1] + h / 2 * j, centre[2] + uz / 2 * i + nz * k];
    quad(c.solid, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [nx / t, 0, nz / t], m.GRIS_VERT, 0);
    quad(c.solid, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), [-nx / t, 0, -nz / t], m.GRIS_VERT, 0);
    quad(c.solid, P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), [0, 1, 0], m.GRIS_VERT, 0);
  }
  const [sx, sz] = r.pos(0, 0.03);                                                        // the seam of light between the leaves
  line(c.lines, [sx, y0 + 0.08, sz], [sx, y0 + h - 0.08, sz], [1, 0.82, 0.62], 0.55);
  r.bloc(c.solid, -0.06, 0.06, 0.04, 0.16, y0, y0 + 0.3, m.ZINC);                          // a bucket in the recess
  r.bloc(c.solid, -0.22, -0.2, 0.05, 0.07, y0, y0 + 1.6, m.CHENE);                        // a broom standing against its side
}

/** A mullion of the glass wall: a thin iron post in the plane of the glass, from d.y to d.y + d.h. */
export function dessinerMeneau(c, d) {
  const y0 = Number.isFinite(d.y) ? d.y : 0;
  box(c.solid, d.x - d.w / 2, y0, d.z - d.d / 2, d.x + d.w / 2, y0 + d.h, d.z + d.d / 2, MATIERES.FER);
}

/** A stone threshold: a flat slab, a lighter edge. */
export function dessinerSeuil(c, d) {
  const h = Math.max(d.h, 0.02);
  box(c.solid, d.x - d.w / 2, 0, d.z - d.d / 2, d.x + d.w / 2, h, d.z + d.d / 2, MATIERES.PIERRE);
  const col = MATIERES.PIERRE.map(v => v * 2.2);
  line(c.lines, [d.x - d.w / 2, h + 0.002, d.z - d.d / 2], [d.x - d.w / 2, h + 0.002, d.z + d.d / 2], col, 0.25);
  line(c.lines, [d.x + d.w / 2, h + 0.002, d.z - d.d / 2], [d.x + d.w / 2, h + 0.002, d.z + d.d / 2], col, 0.25);
}

/**
 * The glass door of the hall, read as a door: a brass frame (two jambs and a lintel, `cadre-porte` of the plan: w thick, d wide, h high), the
 * pane in its opening, a bar at a hand's height and a transom. The threshold (`seuil`) and the mullions (`meneau`) are decor of their own.
 */
export function dessinerPorteVitree(c, d, n) {
  const m = MATIERES, r = reperer(d, n), L = r.longueur / 2, p = r.epais, h = d.h, J = 0.07;
  r.bloc(c.solid, -L, -L + J, 0, p, 0, h, m.LAITON, 0.12);
  r.bloc(c.solid, L - J, L, 0, p, 0, h, m.LAITON, 0.12);
  r.bloc(c.solid, -L + J, L - J, 0, p, h - J, h, m.LAITON, 0.12);
  r.bloc(c.solid, -L + J, L - J, 0, p, 2.05, 2.1, m.LAITON, 0.12);                        // the transom bar
  r.bloc(c.solid, -L + J, L - J, 0, p, 0.95, 1.0, m.LAITON, 0.12);                        // the push bar
  const a = r.pos(-L + J, p / 2), b = r.pos(L - J, p / 2), norm = [n[0], 0, n[1]];
  aPlat(c, [a[0], 0.02, a[1]], [b[0], 0.02, b[1]], [b[0], h - J, b[1]], [a[0], h - J, a[1]], norm);
  const [mx, mz] = r.pos(0, p / 2);                                                      // the two leaves meet in the middle
  line(c.lines, [mx, 0.05, mz], [mx, h - J, mz], m.LAITON.map(v => v * 1.8), 0.4);
  frameLines(c.lines, a[0], a[1], b[0], b[1], 0.02, h - J, m.LAITON.map(v => v * 1.5), 0.3);
}
