// The plan, read (D170 (d) 290): from a plan object (js/musee/plan.js, written from _outils/plan/plan.json) it works out
// everything the engine needs and the plan does not say: the walls (the edges of the rooms, one wall where two rooms
// touch, a hole where a door stands, the cloisons added), the doors with both of their sides, the windows and skylights,
// the building's bounds, the graph of the rooms, the distances from door to door, the rooms that have a page, the scale
// of the model. The rules are those of the plan checker (coord-1020/rapports/site-lieu-plan/outils/valider-plan.mjs):
// it is not redone otherwise. Pure: no DOM, no GL, no clock, no import, so Node and the browser play it alike.
// Units are metres, x to the east, z to the south, y up. An axis "h" is a line z = c running along x (from a to b); an axis
// "v" is a line x = c running along z.

export const HAUTEUR_DEHORS = 4.2;   // the reference height of an open-air space (it has no ceiling)
export const MUR_DEFAUT = 0.3;       // a room's walls, when it does not say
export const DEVANT_PORTE = 0.9;     // the way points of a door: this far before and after its middle
export const MARGE_TABLE = 0.1;      // what the model leaves free around itself on its table
export const RAYON_CORPS = 0.32;     // the visitor's body (marche.js RAYON): the way keeps this far from every solid
export const MARGE_ROUTE = 0.02;     // and a little more at the corners it turns round, so that the walk's pushing never touches it

const EPS = 1e-6;
const r6 = v => Math.round(v * 1e6) / 1e6;
const ok = v => typeof v === "number" && Number.isFinite(v);
const r2 = v => Math.round(v * 100) / 100;

function exige(cond, texte) { if (!cond) throw new Error(`plan: ${texte}`); }

/** The rest of an interval [a, b] once the intervals of `coupes` are taken out of it. */
function soustraire(a, b, coupes) {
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

const lire = (s, i) => {
  exige(s && typeof s.id === "string" && s.id, `la salle n°${i + 1} n'a pas d'identifiant`);
  exige(["x0", "z0", "x1", "z1"].every(k => ok(s[k])) && s.x1 > s.x0 && s.z1 > s.z0, `la salle « ${s.id} » n'a pas de surface`);
  const genre = s.genre === "transit" || s.genre === "exterieur" ? s.genre : "contenu";
  const h = ok(s.hauteur) ? s.hauteur : genre === "exterieur" ? HAUTEUR_DEHORS : 3;
  return {
    id: s.id, nom: s.nom || s.id, court: s.court, x0: r6(s.x0), z0: r6(s.z0), x1: r6(s.x1), z1: r6(s.z1), genre, h,
    mur: ok(s.mur) ? Math.min(0.6, Math.max(0.3, s.mur)) : MUR_DEFAUT, sol: s.sol, lumiere: s.lumiere, plafond: s.plafond, murs_matiere: s.murs_matiere, teinte: s.teinte, page: s.page, sous: s.sous,
    contenu: genre === "contenu" && !!s.page, dehors: genre === "exterieur", idx: i,
  };
};

/** The edges two rooms share: [{ axe, c, a, b }]. */
function aretesCommunes(A, B) {
  const out = [], ov = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];
  for (const [P, Q] of [[A, B], [B, A]]) {
    if (Math.abs(P.z1 - Q.z0) < EPS) { const [a, b] = ov(P.x0, P.x1, Q.x0, Q.x1); if (b - a > EPS) out.push({ axe: "h", c: P.z1, a, b }); }
    if (Math.abs(P.x1 - Q.x0) < EPS) { const [a, b] = ov(P.z0, P.z1, Q.z0, Q.z1); if (b - a > EPS) out.push({ axe: "v", c: P.x1, a, b }); }
  }
  return out;
}

/** The height of a wall: that of the tallest room that is built on it; an open-air space only when no built room is. */
function hauteurPiece(ids, parId) {
  let bati = -1, dehors = -1;
  for (const id of ids) { const s = parId.get(id); if (s.dehors) dehors = Math.max(dehors, s.h); else bati = Math.max(bati, s.h); }
  return bati >= 0 ? bati : dehors;
}

/** The pieces of wall: every edge of every room, where the rooms that cover it (and so the wall) change, cut there; the thickest wins. */
function pieces(salles, parId) {
  const lignes = { h: new Map(), v: new Map() };
  const ajoute = (axe, cle, e) => { if (!lignes[axe].has(cle)) lignes[axe].set(cle, []); lignes[axe].get(cle).push(e); };
  for (const s of salles) {
    ajoute("h", s.z0, { a: s.x0, b: s.x1, s }); ajoute("h", s.z1, { a: s.x0, b: s.x1, s });
    ajoute("v", s.x0, { a: s.z0, b: s.z1, s }); ajoute("v", s.x1, { a: s.z0, b: s.z1, s });
  }
  const out = [];
  for (const axe of ["h", "v"]) for (const [cle, aretes] of lignes[axe]) {
    const pts = [...new Set(aretes.flatMap(e => [e.a, e.b]))].sort((p, q) => p - q);
    const brut = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], cov = aretes.filter(e => e.a <= p + EPS && e.b >= q - EPS);
      if (!cov.length) continue;
      const ids = [...new Set(cov.map(x => x.s.id))].sort();
      brut.push({ axe, c: cle, a: p, b: q, e: Math.max(...cov.map(x => x.s.mur)), salles: ids, haut: hauteurPiece(ids, parId) });
    }
    for (const m of brut) {
      const d = out[out.length - 1];
      if (d && d.axe === axe && d.c === cle && Math.abs(d.b - m.a) < EPS && d.e === m.e && d.salles.join() === m.salles.join()) d.b = m.b;
      else out.push(m);
    }
  }
  return out;
}

const rectPiece = (p, u, v) => p.axe === "h" ? [u, p.c - p.e / 2, v, p.c + p.e / 2] : [p.c - p.e / 2, u, p.c + p.e / 2, v];
const surLigne = (liste, p) => liste.filter(o => o.axe === p.axe && Math.abs(o.c - p.c) < EPS).map(o => [o.a, o.b]);

const segment = (axe, c, a, b) => axe === "h" ? [a, c, b, c] : [c, a, c, b];

/** The normal of a door or a window of a room's wall, from `salle`, across the line `c` of axis `axe`: toward the outside of that room. */
function normaleHors(S, axe, c) {
  if (axe === "h") return Math.abs(c - S.z1) < EPS ? [0, 1] : [0, -1];
  return Math.abs(c - S.x1) < EPS ? [1, 0] : [-1, 0];
}

/**
 * Everything the engine reads, from a plan:
 *   salles      the rooms { id, nom, court, x0, z0, x1, z1, genre, h, mur, sol, lumiere, plafond, murs_matiere, teinte, page, sous, contenu, dehors, idx }
 *   parId       Map id -> room
 *   pieces      the whole wall pieces { axe, c, a, b, e, salles, haut }
 *   murs        the walls as they are drawn: the pieces cut by the doors, joined when their thickness and height agree
 *               { axe, c, a, b, e, haut, salles, seg: [x0, z0, x1, z1] } (a window does not cut a wall: it is in the wall)
 *   rectsMarche the walls (cut by the doors only) and the cloisons, as rectangles [x0, z0, x1, z1]: what stops a visitor
 *   rectsVue    the same, also cut by the windows: what stops the sight
 *   cloisons    { x0, z0, x1, z1, e, axe, c, a, b, rect }
 *   portes      the doors, between any two rooms { id, entre, de, vers, x0, z0, x1, z1, axe, c, a, b, largeur, type, haut, e, mx, mz,
 *               nx, nz (from `de` into `vers`), avant, apres (the points a step before and after, [x, z]) }
 *   fenetres    the windows { salle, vers (the room on the other side, or null), x0, z0, x1, z1, axe, c, a, b, allege, haut, sur,
 *               ouverte, claustra, nx, nz (toward the outside) }
 *   verrieres   the skylights { salle, type, x0, z0, x1, z1 }
 *   meubles     the named furniture { nom: [x0, z0, x1, z1] }; bloquants: the rectangles of the furniture and of the decor that blocks
 *   cercles     what stands round on the floor, [x, z, r] with the body's own reading (marche.js): the works that have a radius (the map's
 *               table bare, the rest 0.1 m larger)
 *   decor, reperes, arrivees, entree, parcours  as the plan says them
 *   seuils      { demi_m, par_espace: { id: { demi_m } } }: the half-depth of a threshold, by default and for the spaces that say their own (lieu.js); null when it does not
 *   air, son    what the plan says of its air (a density per space) and its sound (son.par_espace: a floor and a reverberation time per space);
 *               null when it does not (nothing is read from them here: lieu.js and acoustique.js do). Its clock, moments, scales, lots, summary
 *               and the notes of its rooms are in plan-reserve.js, loaded by what reads them.
 *   bornes      { x0, z0, x1, z1, l, p } the building's box
 *   graphe      { ids, voisins: { id: [{ porte, vers }] }, rang: { id: 0..1 } (the door depth from the entrance, over the greatest),
 *                 profondeur: { id }, distances: door to door [[m]] (Infinity if unreachable), connexe: bool, boucles: number }
 *   contenu     the ids of the rooms that have a page
 *   maquette    { x, z (the table's middle), hauteur, echelle, ox, oz (the building's middle) }: the plan's own scale when it says one and the
 *               building fits its table (a clear error when it does not), else the largest 1 / n that fits
 */
export function deriver(plan) {
  exige(plan && Array.isArray(plan.salles) && plan.salles.length, "il manque « salles »");
  const salles = plan.salles.map(lire), parId = new Map(salles.map(s => [s.id, s]));
  exige(parId.size === salles.length, "deux salles portent le même identifiant");
  const salleDe = (x, z, tol = 0) => salles.find(s => x >= s.x0 - tol && x <= s.x1 + tol && z >= s.z0 - tol && z <= s.z1 + tol) || null;

  // ---- doors
  const portes = (plan.portes || []).map((p, i) => {
    exige(p && typeof p.id === "string" && Array.isArray(p.entre) && p.entre.length === 2, `la porte n°${i + 1} n'a pas de « entre »`);
    const [ida, idb] = p.entre, A = parId.get(ida), B = parId.get(idb);
    exige(A && B && A !== B, `la porte « ${p.id} » relie des salles qui n'existent pas ou la même salle`);
    exige(["x0", "z0", "x1", "z1"].every(k => ok(p[k])), `la porte « ${p.id} » n'a pas ses quatre coordonnées`);
    const h = Math.abs(p.z1 - p.z0) < EPS, v = Math.abs(p.x1 - p.x0) < EPS;
    exige(h !== v, `la porte « ${p.id} » doit suivre un mur`);
    const axe = h ? "h" : "v", c = h ? p.z0 : p.x0, a = Math.min(h ? p.x0 : p.z0, h ? p.x1 : p.z1), b = Math.max(h ? p.x0 : p.z0, h ? p.x1 : p.z1);
    const mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    const [nx, nz] = normaleHors(A, axe, c);
    return {
      id: p.id, entre: [ida, idb], de: ida, vers: idb, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, axe, c, a, b, largeur: b - a, type: p.type || "arche",
      haut: ok(p.haut) ? p.haut : 2.9, e: Math.max(A.mur, B.mur), mx, mz, nx, nz,
      avant: [mx - nx * DEVANT_PORTE, mz - nz * DEVANT_PORTE], apres: [mx + nx * DEVANT_PORTE, mz + nz * DEVANT_PORTE],
    };
  });

  // ---- windows, skylights
  const fenetres = (plan.fenetres || []).map((f, i) => {
    const S = parId.get(f.salle);
    exige(S && ["x0", "z0", "x1", "z1"].every(k => ok(f[k])), `la fenêtre n°${i + 1} n'a pas sa salle ou ses coordonnées`);
    const h = Math.abs(f.z1 - f.z0) < EPS, axe = h ? "h" : "v", c = h ? f.z0 : f.x0;
    const a = Math.min(h ? f.x0 : f.z0, h ? f.x1 : f.z1), b = Math.max(h ? f.x0 : f.z0, h ? f.x1 : f.z1);
    const [nx, nz] = normaleHors(S, axe, c), mx = h ? (a + b) / 2 : c, mz = h ? c : (a + b) / 2;
    const autre = salleDe(mx + nx * 0.05, mz + nz * 0.05);
    return {
      salle: S.id, vers: autre && autre !== S ? autre.id : null, x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, axe, c, a, b,
      allege: ok(f.allege) ? f.allege : 0.9, haut: ok(f.haut) ? f.haut : 2.8, sur: f.sur, ouverte: !!f.ouverte, claustra: !!f.claustra, fente: !!f.fente, nx, nz,
    };
  });
  const verrieres = (plan.verrieres || []).map(v => ({
    salle: v.salle, type: v.type, x0: Math.min(v.x0, v.x1), z0: Math.min(v.z0, v.z1), x1: Math.max(v.x0, v.x1), z1: Math.max(v.z0, v.z1),
  }));

  // ---- walls
  const bruts = pieces(salles, parId);
  const murs = [];
  for (const p of bruts) {
    for (const [u, v] of soustraire(p.a, p.b, surLigne(portes, p))) {
      const d = murs[murs.length - 1];
      if (d && d.axe === p.axe && d.c === p.c && Math.abs(d.b - u) < EPS && d.e === p.e && d.haut === p.haut) { d.b = v; d.seg = segment(d.axe, d.c, d.a, v); d.salles = [...new Set([...d.salles, ...p.salles])].sort(); }
      else murs.push({ axe: p.axe, c: p.c, a: u, b: v, e: p.e, haut: p.haut, salles: p.salles, seg: segment(p.axe, p.c, u, v) });
    }
  }
  const cloisons = (plan.cloisons || []).map((k, i) => {
    exige(Array.isArray(k) && k.length >= 5 && k.slice(0, 5).every(ok), `la cloison n°${i + 1} doit être [x0, z0, x1, z1, épaisseur]`);
    const [x0, z0, x1, z1, e] = k, h = Math.abs(z1 - z0) < EPS;
    const rect = h ? [Math.min(x0, x1), z0 - e / 2, Math.max(x0, x1), z0 + e / 2] : [x0 - e / 2, Math.min(z0, z1), x0 + e / 2, Math.max(z0, z1)];
    return { x0, z0, x1, z1, e, axe: h ? "h" : "v", c: h ? z0 : x0, a: h ? Math.min(x0, x1) : Math.min(z0, z1), b: h ? Math.max(x0, x1) : Math.max(z0, z1), rect };
  });
  const rectsMarche = [], rectsVue = [];
  for (const p of bruts) {
    const u0 = p.a - p.e / 2, v0 = p.b + p.e / 2;
    for (const [u, v] of soustraire(u0, v0, surLigne(portes, p))) rectsMarche.push(rectPiece(p, u, v));
    for (const [u, v] of soustraire(u0, v0, [...surLigne(portes, p), ...surLigne(fenetres, p)])) rectsVue.push(rectPiece(p, u, v));
  }
  for (const k of cloisons) { rectsMarche.push(k.rect); rectsVue.push(k.rect); }

  // ---- furniture, decor
  const meubles = {}, bloquants = [];
  for (const [nom, r] of Object.entries(plan.meubles || {})) {
    exige(Array.isArray(r) && r.length === 4 && r.every(ok), `le meuble « ${nom} » doit être [x0, z0, x1, z1]`);
    meubles[nom] = [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
    bloquants.push(meubles[nom]);
  }
  const decor = plan.decor || [];
  // (a door that does not open, `ferme`, stops the walk like a wall: D170 (d) 239; a lamp that hangs, `suspendue`, does not: one walks under it, D170 (d) 269)
  for (const d of decor) if ((d.bloque || d.ferme) && !d.suspendue) { const w = ok(d.w) ? d.w : 1, p = ok(d.d) ? d.d : 1; bloquants.push([d.x - w / 2, d.z - p / 2, d.x + w / 2, d.z + p / 2]); }
  // what stands round on the floor, as the walk reads it (marche.js): the works with a radius, 0.1 m more except the map's table
  const cercles = (plan.oeuvres || []).filter(o => ok(o.r) && o.r > 0 && ok(o.x) && ok(o.z)).map(o => [o.x, o.z, o.r + (o.type === "carte" ? 0 : 0.1)]);

  // ---- bounds
  const bornes = { x0: Math.min(...salles.map(s => s.x0)), z0: Math.min(...salles.map(s => s.z0)), x1: Math.max(...salles.map(s => s.x1)), z1: Math.max(...salles.map(s => s.z1)) };
  bornes.l = bornes.x1 - bornes.x0; bornes.p = bornes.z1 - bornes.z0;

  // ---- graph of the rooms (doors only: a window is not a way), depth from the entrance, distances from door to door
  const ids = salles.map(s => s.id), voisins = Object.fromEntries(ids.map(id => [id, []]));
  portes.forEach((p, k) => { voisins[p.de].push({ porte: k, vers: p.vers }); voisins[p.vers].push({ porte: k, vers: p.de }); });
  const entree = plan.entree || {}, depart = parId.has(entree.salle) ? entree.salle : ids[0];
  const profondeur = { [depart]: 0 };
  for (const file = [depart]; file.length;) { const id = file.shift(); for (const v of voisins[id]) if (!(v.vers in profondeur)) { profondeur[v.vers] = profondeur[id] + 1; file.push(v.vers); } }
  const connexe = ids.every(id => id in profondeur), plus = Math.max(1, ...Object.values(profondeur));
  const rang = Object.fromEntries(ids.map(id => [id, id in profondeur ? profondeur[id] / plus : 1]));
  const N = portes.length, distances = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => i === j ? 0 : Infinity));
  portes.forEach((P, i) => portes.forEach((Q, j) => {
    if (i !== j && [Q.de, Q.vers].some(id => id === P.de || id === P.vers)) distances[i][j] = Math.hypot(P.mx - Q.mx, P.mz - Q.mz);
  }));
  for (let m = 0; m < N; m++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (distances[i][m] + distances[m][j] < distances[i][j]) distances[i][j] = distances[i][m] + distances[m][j];
  const graphe = { ids, voisins, rang, profondeur, distances, connexe, boucles: portes.length - ids.length + 1 };

  // ---- the model: the scale is the largest 1 / n at which the building fits the table it stands on
  const mq = plan.maquette || {};
  let echelle = ok(mq.echelle) && mq.echelle > 0 ? mq.echelle : 1 / 16;
  const table = Object.values(meubles).find(r => ok(mq.x) && ok(mq.z) && mq.x >= r[0] && mq.x <= r[2] && mq.z >= r[1] && mq.z <= r[3]);
  if (table) {
    const e = Math.min((table[2] - table[0] - 2 * MARGE_TABLE) / bornes.l, (table[3] - table[1] - 2 * MARGE_TABLE) / bornes.p);
    if (ok(mq.echelle) && mq.echelle > 0) {
      // the plan says its scale (D170 (d) 220): it is kept, and a building that does not fit the table is said so, not shrunk in silence
      exige(mq.echelle <= e * (1 + 1e-6), `la maquette à 1/${r2(1 / mq.echelle)} ne tient pas sur sa table : le bâtiment fait ${r2(bornes.l * mq.echelle)} × ${r2(bornes.p * mq.echelle)} m, la table ${r2(table[2] - table[0] - 2 * MARGE_TABLE)} × ${r2(table[3] - table[1] - 2 * MARGE_TABLE)} m utiles (il faut 1/${Math.ceil(1 / e - 1e-9)} ou plus petit)`);
    } else if (e > 0) echelle = 1 / Math.ceil(1 / e - 1e-9);
  }
  const maquette = { x: mq.x, z: mq.z, hauteur: ok(mq.hauteur) ? mq.hauteur : 0.92, echelle, ox: (bornes.x0 + bornes.x1) / 2, oz: (bornes.z0 + bornes.z1) / 2 };

  return {
    salles, parId, pieces: bruts, murs, rectsMarche, rectsVue, cloisons, portes, fenetres, verrieres, meubles, bloquants, cercles, decor,
    reperes: plan.reperes || [], arrivees: plan.arrivees || {}, entree: plan.entree || null, parcours: plan.parcours || [], bornes, graphe,
    contenu: salles.filter(s => s.contenu).map(s => s.id), maquette, salleDe,
    // what the plan says and the engine reads only where a module asks (lieu.js the air, acoustique.js the sound): kept, not thrown away (D170 (d) 221);
    // what no module reads yet (the clock, the lots, the moments, the summary, the notes) is in plan-reserve.js, off the image (D170 (d) 239)
    seuils: plan.seuils && typeof plan.seuils === "object" ? plan.seuils : null,
    air: plan.air && typeof plan.air === "object" ? plan.air : null, son: plan.son && typeof plan.son === "object" ? plan.son : null,
  };
}

/** The room a point is in (the walls' lines included; the first room that holds it), or null. */
export const salleDans = (derive, x, z) => derive.salleDe(x, z);

/** The room nearest to a point (the room itself when the point is in one): never null for a plan with rooms. */
export function salleProche(derive, x, z) {
  const ici = derive.salleDe(x, z);
  if (ici) return ici;
  let meilleure = null, dmin = Infinity;
  for (const s of derive.salles) {
    const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1));
    if (d < dmin) { dmin = d; meilleure = s; }
  }
  return meilleure;
}

// ---------- The way ----------
// A visibility graph over the doors and the corners of what stands in the rooms (D170 (d) 222). The nodes: the points a step before and
// after each door, and, round every obstacle (a piece of furniture, a decor that blocks, a cloison, a work's round foot), the points where a
// body of RAYON_CORPS goes round it: the corners of the rectangle pushed out by the body (and a little more), eight points on the circle
// pushed out by the body. The edges: a straight line between two nodes of one room that no obstacle (pushed out by the body) is crossed
// by, and the step through a door. The graph is made once per plan (it does not move); a call adds its two ends. Shortest way by Dijkstra.
const TOL = 1e-3, N_CERCLE = 8;

/** The distance from a point to a rectangle [x0, z0, x1, z1] (0 inside). */
const distRect = (r, x, z) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
/** The distance from a point to a segment. */
function distSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
/** Does the segment A-B cross the open rectangle pushed out by `e`? (Liang-Barsky: grazing a side does not count.) */
function coupeRect(ax, az, bx, bz, r, e) {
  const x0 = r[0] - e, z0 = r[1] - e, x1 = r[2] + e, z1 = r[3] + e, dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) {
    if (Math.abs(p) < 1e-12) { if (q <= 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-9;
}
/** The distance from a segment to a rectangle (0 when it crosses or touches it): the nearest pair is an end and the rectangle, or a corner and the segment. */
function distSegmentRect(ax, az, bx, bz, r) {
  if (coupeRect(ax, az, bx, bz, r, 0)) return 0;
  let d = Math.min(distRect(r, ax, az), distRect(r, bx, bz));
  d = Math.min(d, distSegment(r[0], r[1], ax, az, bx, bz), distSegment(r[2], r[1], ax, az, bx, bz), distSegment(r[2], r[3], ax, az, bx, bz), distSegment(r[0], r[3], ax, az, bx, bz));
  return d;
}
/**
 * Does the segment A-B go nearer than `marge` to a solid of `liste` ({ r: [x0, z0, x1, z1] } or { c: [x, z, r] })? An end that is itself
 * nearer than `marge` to a solid (a visitor standing against a showcase, a target at a foot) is let go as far as it stands: the margin for
 * that solid is the nearer end's own distance. A solid an end is inside of is not counted.
 */
function mord(liste, ax, az, bx, bz, marge) {
  const lo = Math.min(ax, bx) - marge, hi = Math.max(ax, bx) + marge, lz = Math.min(az, bz) - marge, hz = Math.max(az, bz) + marge;
  for (let i = 0; i < liste.length; i++) {
    const o = liste[i];
    if (o.r) {
      const r = o.r;
      if (hi < r[0] || lo > r[2] || hz < r[1] || lz > r[3]) continue;
      // the body is round: it is the distance that counts, not a rectangle pushed out by a square (a start a body's width from a corner on its diagonal is clear,
      // and the way out of it too; D170 (d) 239)
      const m = Math.min(marge, distRect(r, ax, az), distRect(r, bx, bz)) - TOL;
      if (m > 0 && distSegmentRect(ax, az, bx, bz, r) < m) return true;
    } else {
      const [cx, cz, cr] = o.c;
      if (hi < cx - cr || lo > cx + cr || hz < cz - cr || lz > cz + cr) continue;
      const m = Math.min(marge, Math.hypot(ax - cx, az - cz) - cr, Math.hypot(bx - cx, bz - cz) - cr) - TOL;
      if (m > 0 && distSegment(cx, cz, ax, az, bx, bz) < cr + m) return true;
    }
  }
  return false;
}

const grapheDe = new WeakMap();
/** The graph of a derived plan, made once: { obstacles, murs, noeuds: [{ x, z, salle }], voisins: [[{ v, d }]], nPortes } (the first 2 × doors nodes are the door points). */
function graphe(derive) {
  let g = grapheDe.get(derive);
  if (g) return g;
  const obstacles = [...derive.bloquants.map(r => ({ r })), ...derive.cloisons.map(k => ({ r: k.rect })), ...derive.cercles.map(c => ({ c }))];
  const murs = derive.rectsMarche.map(r => ({ r }));
  const noeuds = [];
  for (const p of derive.portes) { noeuds.push({ x: p.avant[0], z: p.avant[1], salle: p.de }); noeuds.push({ x: p.apres[0], z: p.apres[1], salle: p.vers }); }
  const nPortes = noeuds.length, marge = RAYON_CORPS + MARGE_ROUTE;
  // a corner node must stand in a room, a body's width from every solid and every wall
  const salleLibre = (x, z) => {
    const s = derive.salleDe(x, z);
    if (!s) return null;
    for (const o of obstacles) if ((o.r ? distRect(o.r, x, z) : Math.hypot(x - o.c[0], z - o.c[1]) - o.c[2]) < RAYON_CORPS - 0.01) return null;
    for (const w of murs) if (distRect(w.r, x, z) < RAYON_CORPS - 0.01) return null;
    return s.id;
  };
  for (const o of obstacles) {
    const pts = [];
    if (o.r) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([sx < 0 ? o.r[0] - marge : o.r[2] + marge, sz < 0 ? o.r[1] - marge : o.r[3] + marge]);
    else for (let k = 0; k < N_CERCLE; k++) { const a = 2 * Math.PI * (k + 0.5) / N_CERCLE, R = (o.c[2] + marge) / Math.cos(Math.PI / N_CERCLE); pts.push([o.c[0] + R * Math.cos(a), o.c[1] + R * Math.sin(a)]); }
    for (const [x, z] of pts) { const salle = salleLibre(x, z); if (salle) noeuds.push({ x: r6(x), z: r6(z), salle }); }
  }
  const voisins = noeuds.map(() => []);
  for (let i = 0; i < noeuds.length; i++) for (let j = i + 1; j < noeuds.length; j++) {
    const a = noeuds[i], b = noeuds[j];
    if (a.salle !== b.salle || mord(obstacles, a.x, a.z, b.x, b.z, RAYON_CORPS)) continue;
    if (mord(murs, a.x, a.z, b.x, b.z, RAYON_CORPS - 0.02)) continue;                  // (the door points too: a line from a door's step to another's may graze a jamb)
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    voisins[i].push({ v: j, d }); voisins[j].push({ v: i, d });
  }
  g = { obstacles, murs, noeuds, voisins, nPortes };
  grapheDe.set(derive, g);
  return g;
}

/** Makes the graph of the way now (about 35 ms on the final plan, once): a guide that leads asks for it at idle time, so that her first way does not cost a frame. */
export function preparerChemin(derive) { graphe(derive); }

/** Can a body of RAYON_CORPS go straight from A to B: no solid, no wall, no cloison nearer than its radius? (An end already nearer to a solid is let go as far as it stands.) */
export function segmentLibre(derive, ax, az, bx, bz) {
  const g = graphe(derive);
  return !mord(g.obstacles, ax, az, bx, bz, RAYON_CORPS) && !mord(g.murs, ax, az, bx, bz, RAYON_CORPS - 0.02);
}

/**
 * The point a guide holds on a way (cheminPlan) for a visitor at (x, z): `devant` metres along it (at most what is left), but nearer, 0.2 m at a time and at each
 * turn of the way, while the visitor cannot walk straight to it (a way that goes round the end of a partition has its point on the other side of it, and the visitor
 * would push against the wall without moving: D170 (d) 239). The turns are tried too: a visitor close to a corner has no other point than the next turn.
 */
export function pointDuGuide(derive, route, x, z, reste, devant = 2.2) {
  const sur = s0 => {
    let s = s0, i = 1, p = route[0];
    while (i < route.length) {
      const q = route[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (s <= L) return L > 0 ? [p[0] + (q[0] - p[0]) * s / L, p[1] + (q[1] - p[1]) * s / L] : [p[0], p[1]];
      s -= L; p = q; i++;
    }
    return route.at(-1);
  };
  const smax = Math.min(devant, reste);
  let p = sur(smax);
  if (segmentLibre(derive, x, z, p[0], p[1])) return p;
  const essais = [];                                                             // the distances along the way to try, the farthest first
  for (let s = smax - 0.2; s > 0.05; s -= 0.2) essais.push(s);
  for (let i = 1, c = 0; i < route.length - 1; i++) { c += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]); if (c > 0.02 && c < smax) essais.push(c); }
  essais.sort((a, b) => b - a);
  for (const s of essais) { p = sur(s); if (segmentLibre(derive, x, z, p[0], p[1])) return p; }
  return [x, z];                                                                 // none: she stays with the visitor
}

/** Is the point in a room and a body's width (less a centimetre) from every solid, every wall and every cloison? */
export function pointLibre(derive, x, z, marge = RAYON_CORPS - 0.01) {
  const g = graphe(derive);
  if (!derive.salleDe(x, z)) return false;
  for (const o of g.obstacles) if ((o.r ? distRect(o.r, x, z) : Math.hypot(x - o.c[0], z - o.c[1]) - o.c[2]) < marge) return false;
  for (const w of g.murs) if (distRect(w.r, x, z) < marge) return false;
  return true;
}

/** The nearest AlmaS floats to a visitor (m) when the place beside them is in a wall: closer, her light is a headlamp that doubles the wall in front of them (B3, D170 (d) 490). */
export const AUPRES_MIN = 0.7;

/**
 * Where a companion that floats beside the visitor can be: the point (tx, tz) when it is clear (a body's width from every wall and solid, 0.3 m by
 * default), otherwise the nearest clear point on the line from (bx, bz), where the companion would be dead ahead, to (tx, tz); (bx, bz) itself when
 * none is (D170 (d) 226: AlmaS, 0.85 m to the right of the visitor, stood in the jamb of a door 1.6 m wide).
 */
export function pointDegage(derive, bx, bz, tx, tz, marge = 0.3, visiteur = null) {
  for (let k = 0; k <= 8; k++) {
    const t = 1 - k / 8, x = bx + (tx - bx) * t, z = bz + (tz - bz) * t;
    if (pointLibre(derive, x, z, marge)) return [x, z];
  }
  // dead ahead is in a wall too (a visitor against a wall, a partition, a door's side): the nearest clear point on the line from there back to the visitor, as long as it is
  // not at the visitor's face (AlmaS' light would stand between them and the wall: B3, D170 (d) 490); else beside them (their right, their left), else behind; else the old way.
  if (visiteur) {
    const [vx, vz] = visiteur, loin = (x, z) => Math.hypot(x - vx, z - vz) >= AUPRES_MIN - 1e-9;
    for (let k = 1; k < 8; k++) {
      const x = bx + (vx - bx) * k / 8, z = bz + (vz - bz) * k / 8;
      if (loin(x, z) && pointLibre(derive, x, z, marge)) return [x, z];
    }
    let ax = bx - vx, az = bz - vz;                                                 // the way ahead, from the visitor
    const al = Math.hypot(ax, az);
    if (al > 1e-6) {
      ax /= al; az /= al;
      const dx = tx - bx, dz = tz - bz, dl = Math.hypot(dx, dz);
      const rx = dl > 1e-6 ? dx / dl : -az, rz = dl > 1e-6 ? dz / dl : ax;       // their right (the side the place was asked on), else the perpendicular
      for (const d of [0.95, 0.8, AUPRES_MIN]) for (const [ux, uz] of [[rx, rz], [-rx, -rz], [-ax, -az]]) {
        const x = vx + ux * d, z = vz + uz * d;
        if (pointLibre(derive, x, z, marge)) return [x, z];
      }
    }
    for (let k = 1; k < 8; k++) {
      const x = bx + (vx - bx) * k / 8, z = bz + (vz - bz) * k / 8;
      if (pointLibre(derive, x, z, marge)) return [x, z];
    }
  }
  return visiteur ? [visiteur[0], visiteur[1]] : [bx, bz];
}

/**
 * The way from (x, z) to (cx, cz) in the room `salleCible`: a list of points [[x, z], …] that starts at the start and ends at the
 * target. Straight in one room when nothing is in the way; otherwise the shortest way over the visibility graph (graphe, above): through
 * the points a step before and after each door, so that it passes each door in its middle, and round what stands in the rooms, so that it
 * crosses no wall, no cloison, no piece of furniture and no round foot (a body of RAYON_CORPS keeps clear of them all). With no such way (a
 * plan in pieces, a start inside a solid), the way over the doors in straight lines, and failing that straight. It is called once a frame by
 * a guide that leads: the graph is made once, a call adds its two ends and runs Dijkstra on a few hundred nodes.
 */
export function cheminPlan(derive, x, z, salleCible, cx, cz) {
  const ici = salleProche(derive, x, z), cible = derive.parId.get(salleCible);
  const direct = [[x, z], [cx, cz]];
  if (!ici || !cible) return direct;
  const g = graphe(derive);
  if (ici === cible && !mord(g.obstacles, x, z, cx, cz, RAYON_CORPS) && !mord(g.murs, x, z, cx, cz, RAYON_CORPS - 0.02)) return direct;
  return route(g, ici.id, cible.id, x, z, cx, cz, true) || route(g, ici.id, cible.id, x, z, cx, cz, false) || direct;
}

/** One search; `solides` false is the way of straight lines over the doors alone (the engine's first way, kept as the last resort). */
function route(g, idIci, idCible, x, z, cx, cz, solides) {
  const P = g.nPortes, N = g.noeuds.length, S = N, T = N + 1;
  const dist = new Float64Array(N + 2).fill(Infinity), pere = new Int32Array(N + 2).fill(-2), vu = new Uint8Array(N + 2);
  const nx = i => i === S ? x : i === T ? cx : g.noeuds[i].x, nz = i => i === S ? z : i === T ? cz : g.noeuds[i].z;
  const salle = i => i === S ? idIci : i === T ? idCible : g.noeuds[i].salle;
  const relache = (u, v, d) => { if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; pere[v] = u; } };
  // can the two see each other (one of them is the start or the target, or a node asked for by them): no solid crossed, no wall
  const voit = (i, j) => !solides || (!mord(g.obstacles, nx(i), nz(i), nx(j), nz(j), RAYON_CORPS) && !mord(g.murs, nx(i), nz(i), nx(j), nz(j), RAYON_CORPS - 0.02));
  dist[S] = 0; pere[S] = -1;
  for (;;) {
    let u = -1;
    for (let i = 0; i < N + 2; i++) if (!vu[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === T) break;
    vu[u] = 1;
    const sal = salle(u);
    if (u < P) relache(u, u ^ 1, 2 * DEVANT_PORTE);                                  // through the door
    if (u < N && solides) for (const { v, d } of g.voisins[u]) { if (!vu[v]) relache(u, v, d); }
    if (u < N && !solides) for (let v = 0; v < P; v++) if (v !== u && !vu[v] && salle(v) === sal && (v >> 1) !== (u >> 1)) relache(u, v, Math.hypot(nx(v) - nx(u), nz(v) - nz(u)));
    if (u === S) for (let v = 0; v < (solides ? N : P); v++) { if (!vu[v] && salle(v) === sal && voit(S, v)) relache(S, v, Math.hypot(nx(v) - x, nz(v) - z)); }
    if (u !== T && sal === idCible && voit(u, T)) relache(u, T, Math.hypot(cx - nx(u), cz - nz(u)));
  }
  if (!(dist[T] < Infinity)) return null;
  const out = [];
  for (let i = T; i >= 0; i = pere[i]) out.push([nx(i), nz(i)]);
  return out.reverse();
}
