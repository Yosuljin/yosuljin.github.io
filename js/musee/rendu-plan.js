// The museum's drawing at tier 0 for ANY plan (D170 (d) 295): everything is read from the plan and nothing is placed by room. The floors'
// kinds, the walls at the height and the thickness the plan gives them, the panes of the windows (frame and glass), the openings of the
// skylights, the lintels of the doors by type (arch, door, airlock, bay), the open-air spaces without ceiling under a sky, the works and the
// decor as simple volumes (boxes, cylinders) where the plan puts them. rendu.js keeps its own hand-made furniture for TODAY's plan only
// (the same GL calls as before, which the bench of the accroches checks) and calls this for every other plan; the day the drawing by packets
// reads the plan, the hand-made part goes and this file is the tier 0 for every plan.
// Pure: it fills the flat arrays rendu.js hands it (the geometry helpers are those of geometrie.js) and touches neither the DOM nor GL;
// the text of a sign is drawn into a texture later, by rendu.js.
// Step 4, lot A (D170 (d) 260 to 264): every kind of decor of the final plan has its own shape (dessinerDecor), the works wear the plan's "habit"
// (vitrine, panneau, carte, cartel), the model of Mondes is BUILT here from the plan (batirMaquette), and the sky is a state the page hands in
// (creerCiel: rendu.ciel(etat)): what changes with the hour (the lamps, the panes, the stars) is kept apart (S.vivant) and rewritten in place.
import {
  SALLES, MURS_DETAIL, FENETRES, VERRIERES, CLOISONS, DECOR, MEUBLES, OEUVRES, GRAPHE, ARRIVEES, MAQUETTE, enMaquette, PORTE_HAUT,
} from "./batiment.js?v=20261103-r1";
import { quad, box, boite, wall, cylinder, line, circle, frameLines, rectLines, enDeux } from "./geometrie.js?v=20261103-r1";
import { bacsDe, reperePc, orientationPupitre, enRepere } from "./poses.js?v=20261103-r1";
import { dessinerPorteFermee, dessinerPlacard, dessinerPorteVitree, dessinerSeuil, dessinerMeneau, reperer, MATIERES } from "./portes.js?v=20261103-r1";
import { PLAN } from "./plan.js?v=20261103-r1";
import { tx as mot } from "./textes.js?v=20261103-r1";

const CIEL = [0.36, 0.5, 0.95];                 // the sky's hue: a cold blue
const MUR_DEHORS = [0.1, 0.075, 0.085];         // the walls of an open-air space: a little warmer, a little lighter
const HAUTEUR_TITRE = 3.6;                      // where a room's name hangs on its far wall (lowered under a low ceiling)
const ETAGERES = [0.08, 0.5, 0.92, 1.34, 1.76, 2.18, 2.6];

/** The hue of a room as a CSS token name (a passage or a garden has none: the site's accent). */
export const teinteSalle = s => (s && s.teinte) || "--accent";

/** Where the sight from an arrival (x, z, cap) meets the edge of the room: { x, z, nx, nz } (nx, nz: the wall's normal, toward the viewer), or null. */
export function murEnFace(s, a) {
  const dx = -Math.sin(a.cap), dz = -Math.cos(a.cap);
  let t = Infinity, nx = 0, nz = 0;
  const essai = (u, nu, valeur) => { if (Math.abs(u) > 1e-9) { const k = (valeur - (nu ? a.z : a.x)) / u; if (k > 0 && k < t) { t = k; nx = nu ? 0 : -Math.sign(u); nz = nu ? -Math.sign(u) : 0; } } };
  essai(dx, 0, dx > 0 ? s.x1 : s.x0); essai(dz, 1, dz > 0 ? s.z1 : s.z0);
  if (!Number.isFinite(t)) return null;
  return { x: a.x + dx * t, z: a.z + dz * t, nx, nz };
}

/** The thickness of the wall that holds the point (x, z) of its axis: a piece of wall or the lintel of a door there; `repli` when none does. */
export function epaisseurSurAxe(x, z, pieces, repli = 0.3) {
  let e = 0;
  for (const p of pieces) {
    const h = p.axe === "h", across = h ? z : x, along = h ? x : z;
    if (Math.abs(across - p.c) < 1e-6 && along >= p.a - 1e-6 && along <= p.b + 1e-6 && p.e > e) e = p.e;
  }
  return e || repli;
}

/** Fills the arrays of `S` (see rendu.js) with the plan's building. */
export function batirPlan(S) {
  const { solid, glass, lines, points, images, sign, surMur, point, token, lumiere, titre, sous, ecranCanvas, couleurs } = S;
  const { MUR, SOCLE, BOIS, NOIR } = couleurs;
  const ctx = contexte(S), pool = ctx.flaque;            // (a space reads 16 pools of light at most: ctx.flaque counts them)
  const parId = new Map(SALLES.map(s => [s.id, s]));
  const dedans = (x, z) => SALLES.find(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  const dehors = id => { const s = parId.get(id); return !!s && s.genre === "exterieur"; };
  const hautDe = ids => { let bati = -1, air = -1; for (const id of ids) { const s = parId.get(id); if (!s) continue; if (dehors(id)) air = Math.max(air, s.h); else bati = Math.max(bati, s.h); } return bati >= 0 ? bati : air; };
  const accent = token("--accent"), sakura = token("--sakura"), gold = token("--acc-aether");
  const ciel = CIEL;

  // ---------- Walls (the plan's pieces: their own thickness and height), the windows cut into them, the lit edges ----------
  for (const m of MURS_DETAIL) {
    const col = m.salles.some(dehors) ? MUR_DEHORS : MUR;
    const seg = (a, b, y0, y1) => { if (b - a > 1e-6 && y1 - y0 > 1e-6) { if (m.axe === "h") wall(solid, a, m.c, b, m.c, y0, y1, m.e, col); else wall(solid, m.c, a, m.c, b, y0, y1, m.e, col); } };
    const fen = FENETRES.filter(f => f.axe === m.axe && Math.abs(f.c - m.c) < 1e-6 && f.a >= m.a - 1e-6 && f.b <= m.b + 1e-6).sort((p, q) => p.a - q.a);
    let cur = m.a;
    for (const f of fen) {
      seg(cur, f.a, 0, m.haut);
      seg(f.a, f.b, 0, f.allege);                                                         // under the sill
      seg(f.a, f.b, Math.min(f.haut, m.haut), m.haut);                                     // over the pane
      cur = f.b;
      // The pane: a frame on each face and, unless it is open or a lattice, a pane of glass (one sees through it, one does not pass).
      const e = m.e / 2 + 0.012, hue = lumiere(parId.get(f.salle) || SALLES[0]);
      for (const s of [1, -1]) {
        if (m.axe === "h") frameLines(lines, f.a, m.c + e * s, f.b, m.c + e * s, f.allege, f.haut, hue, 0.8);
        else frameLines(lines, m.c + e * s, f.a, m.c + e * s, f.b, f.allege, f.haut, hue, 0.8);
      }
      if (f.claustra) {
        for (let u = f.a + 0.15; u < f.b - 0.05; u += 0.15) { if (m.axe === "h") line(lines, [u, f.allege, m.c], [u, f.haut, m.c], hue, 0.35); else line(lines, [m.c, f.allege, u], [m.c, f.haut, u], hue, 0.35); }
      } else if (!f.ouverte) {
        if (m.axe === "h") ctx.verre([f.a, f.allege, m.c], [f.b, f.allege, m.c], [f.b, f.haut, m.c], [f.a, f.haut, m.c], [0, 0, 1]);
        else ctx.verre([m.c, f.allege, f.a], [m.c, f.allege, f.b], [m.c, f.haut, f.b], [m.c, f.haut, f.a], [1, 0, 0]);
      }
    }
    seg(cur, m.b, 0, m.haut);
    // Lit edges, on each face, in the light of the room it faces.
    const [x0, z0, x1, z1] = m.seg, L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
    for (const side of [1, -1]) {
      const o = m.e / 2 + 0.012, mx = (x0 + x1) / 2 + nx * side * (m.e / 2 + 0.5), mz = (z0 + z1) / 2 + nz * side * (m.e / 2 + 0.5);
      const room = dedans(mx, mz);
      if (!room) continue;
      const c = lumiere(room), ox = nx * side * o, oz = nz * side * o;
      line(lines, [x0 + ox, 0.03, z0 + oz], [x1 + ox, 0.03, z1 + oz], c, 0.55);
      line(lines, [x0 + ox, m.haut - 0.02, z0 + oz], [x1 + ox, m.haut - 0.02, z1 + oz], c, 0.22);
    }
  }
  for (const k of CLOISONS) {          // a cloison stops short of the ceiling: 2.6 m, in the colour of the walls
    const H = Math.min(2.6, hautDe([(dedans(k.x0 + 0.01, k.z0 + 0.01) || SALLES[0]).id]) - 0.4);
    wall(solid, k.x0, k.z0, k.x1, k.z1, 0, H, k.e, MUR);
    line(lines, [k.x0, H + 0.005, k.z0], [k.x1, H + 0.005, k.z1], sakura, 0.3);
  }

  // ---------- Doors: the lintel by type, the frames, the name of the room beyond over each side ----------
  for (const p of GRAPHE.portes) {
    const A = parId.get(p.de), B = parId.get(p.vers), H = hautDe([p.de, p.vers]), e = p.e;
    const col = token(teinteSalle(B)), ux = (p.x1 - p.x0) / p.largeur, uz = (p.z1 - p.z0) / p.largeur;
    if (H > p.haut) wall(solid, p.x0, p.z0, p.x1, p.z1, p.haut, H, e, dehors(p.de) && dehors(p.vers) ? MUR_DEHORS : MUR);
    const dx = -uz * (e / 2 + 0.015), dz = ux * (e / 2 + 0.015);
    const cadre = (s, d) => frameLines(lines, p.x0 + dx * s * d, p.z0 + dz * s * d, p.x1 + dx * s * d, p.z1 + dz * s * d, 0, p.haut, col, 0.9);
    if (p.type === "baie") {            // a bay: two uprights and a lintel edge, no frame round the opening
      for (const [x, z] of [[p.x0, p.z0], [p.x1, p.z1]]) line(lines, [x, 0, z], [x, p.haut, z], col, 0.6);
      line(lines, [p.x0, p.haut, p.z0], [p.x1, p.haut, p.z1], col, 0.6);
    } else {
      cadre(1, 1); cadre(-1, 1);
      if (p.type === "porte") line(lines, [p.x0, p.haut, p.z0], [p.x1, p.haut, p.z1], col, 0.5);
      if (p.type === "sas") { cadre(1, 0); line(lines, [p.x0 - ux * 0.0, 0.02, p.z0], [p.x1, 0.02, p.z1], col, 0.4); }   // an airlock: a third frame in the thickness
    }
    // The names: over the door, on each side, the room that is on the other side.
    if (H - p.haut >= 0.6) {
      const d = e / 2 + 0.03, mx = p.mx, mz = p.mz;
      for (const [cote, autre] of [[-1, B], [1, A]]) {
        const contenu = autre.genre === "contenu", h = contenu ? 0.5 : 0.3;
        const textes = [{ text: (autre.court || autre.nom).toUpperCase(), family: S.SERIF, size: 96 }];
        if (contenu && autre.sous) textes.push(sous(autre.sous, 22));
        surMur(textes, mx + p.nx * cote * d, p.haut + 0.1 + h * 0.6, mz + p.nz * cote * d, p.nx * cote, p.nz * cote, h, token(teinteSalle(autre)), { maxW: Math.max(p.largeur + 0.6, 1.8) });
      }
    }
  }

  // ---------- Floors' pools, skylights, the sky ----------
  for (const s of SALLES) {
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, r = 0.55 * Math.max(s.x1 - s.x0, s.z1 - s.z0);
    if (s.genre === "contenu") pool(cx, cz, r, 0.2, lumiere(s));
    else if (s.genre === "exterieur") pool(cx, cz, r, 0.3, ciel, "jour");
    else pool(cx, cz, r * 0.8, 0.12, lumiere(s));
  }
  for (const v of VERRIERES) {
    const s = parId.get(v.salle), y = s ? s.h : 4, cx = (v.x0 + v.x1) / 2, cz = (v.z0 + v.z1) / 2, w = v.x1 - v.x0, d = v.z1 - v.z0;
    if (v.type === "oculus") circle(lines, cx, y, cz, Math.min(w, d) / 2, ciel, 0.8); else rectLines(lines, v.x0, v.z0, v.x1, v.z1, y, ciel, 0.8);
    ctx.ecrire("glass", REGIME.VERRIERE, a => quad(a, [v.x0, y, v.z0], [v.x0, y, v.z1], [v.x1, y, v.z1], [v.x1, y, v.z0], [0, -1, 0], ciel, 0.7));
    pool(cx, cz, Math.max(w, d) * 0.9, 0.55, ciel, "jour");
    for (let i = 0; i < 4; i++) point(v.x0 + (i + 0.5) / 4 * w, y + 0.2, cz, ciel, 0.4, 0.3);
  }
  for (const s of SALLES) {            // an open-air space: no ceiling, a sky of faint light and a few stars
    if (s.genre !== "exterieur") continue;
    const y = s.h + 1.5;
    ctx.ecrire("glass", REGIME.CIEL, a => quad(a, [s.x0, y, s.z0], [s.x0, y, s.z1], [s.x1, y, s.z1], [s.x1, y, s.z0], [0, -1, 0], [0.03, 0.05, 0.12], 1));
    let g = 11 + Math.round(s.x0 * 7 + s.z0 * 3);
    const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 28; i++) ctx.point(s.x0 + hasard() * (s.x1 - s.x0), y + 0.5 + hasard() * 6, s.z0 + hasard() * (s.z1 - s.z0), [1, 0.96, 0.92], 0.5 + hasard() * 0.4, 0.04 + hasard() * 0.05, REGIME.ETOILE);
  }

  // ---------- Each room's name, on the wall it is seen from at the arrival ----------
  const epaisseurs = [...MURS_DETAIL, ...GRAPHE.portes], murs = [...MURS_DETAIL, ...CLOISONS];     // what a sign or a work hangs on
  for (const s of SALLES) {
    if (s.genre !== "contenu" || !s.page) continue;
    const a = ARRIVEES[s.id], mur = a && murEnFace(s, a);
    if (!mur) continue;
    // The sign hangs 5 cm off the face of the wall it is on (surMur adds 2 cm of the 5): the thickness is that of the piece of wall, or of the
    // lintel of the door, that the sight meets (the thickest wall of the two rooms), not the room's own. Over a door it rises above the names of
    // the rooms beyond, which hang on the lintel at the same depth.
    const accueil = s.page === "index.html", e = epaisseurSurAxe(mur.x, mur.z, epaisseurs, s.mur), d = e / 2 + 0.03;
    const horiz = mur.nz !== 0, c = horiz ? mur.z : mur.x, le_long = horiz ? mur.x : mur.z;
    const porte = GRAPHE.portes.find(p => (p.axe === "h") === horiz && Math.abs(p.c - c) < 1e-6 && le_long >= p.a - 1e-6 && le_long <= p.b + 1e-6);
    const audessus = porte && s.h - 0.5 >= porte.haut + 1.5 ? porte.haut + 1.5 : 0;
    const h = Math.max(Math.min(HAUTEUR_TITRE, s.h - 0.7), audessus);
    const textes = accueil
      ? [titre("YOSULJIN", 120), { text: mot("LE MUSÉE · ENTRE LES MONDES"), family: S.MONO, size: 26, weight: 500, spacing: "6px", alpha: 0.8 }]
      : [titre(s.nom.toUpperCase(), 130), sous((s.sous || "").toUpperCase(), 24)];
    surMur(textes, mur.x + mur.nx * d, h, mur.z + mur.nz * d, mur.nx, mur.nz, accueil ? 0.85 : 0.78, accueil ? sakura : token(teinteSalle(s)), { haut: true });
  }

  // ---------- The works ----------
  const carte = OEUVRES.find(o => o.type === "carte");
  for (const o of OEUVRES) {
    const s = parId.get(o.salle), col = o.teinte ? token(o.teinte) : token(teinteSalle(s));
    if (o.type === "carte") {
      // The habit of the map (plan.habit_des_oeuvres.carte): an instrument of brass and glass on a stone plinth, fine rods and glass beads. A bead is lit by the
      // state its project has on the page (a node's `eclat`, read by rendu.js): lit, half lit, only drawn, a clear pearl on a short rod; Lumina's is out.
      cylinder(solid, o.x, o.z, 1.35, 0, 0.98, PIERRE, 24);
      circle(lines, o.x, 0.99, o.z, 1.35, LAITON, 0.8); circle(lines, o.x, 1.06, o.z, 2.25, LAITON, 0.2); circle(lines, o.x, 0.02, o.z, 1.6, LAITON, 0.3);
      pool(o.x, o.z, 4.5, 0.3, CHAUD);
      for (const [a, b] of S.carteLiens) { const A = S.nodes.get(a), B = S.nodes.get(b); line(lines, A.at, B.at, A.id === "lumina" || B.id === "lumina" ? LAITON : A.col.map(v => v * 0.7), 0.45); }
      for (const n of S.nodes.values()) { line(lines, [n.at[0], 1.06, n.at[2]], n.at, LAITON, 0.3); if (n.eclat === undefined) n.eclat = ECLAT_DES_PERLES[n.kind] ?? 1; }
    } else if (o.type === "vitrine") {
      const sz = 0.42, [cx, cz] = o.face || (carte ? [carte.x, carte.z] : [o.x, o.z - 1]);
      const dx = cx - o.x, dz = cz - o.z, L = Math.hypot(dx, dz) || 1, fx = dx / L, fz = dz / L, F = [fx * sz, 0, fz * sz], R = [fz * sz, 0, -fx * sz];
      // The habit of the showcase (plan.habit_des_oeuvres.vitrine): one warm white light, no rings of colour, no point of light; the site's colour is only a small
      // dot on the brass plate of the plinth.
      boite(solid, [o.x, 0.46, o.z], R, [0, 0.46, 0], F, PIERRE);
      boite(glass, [o.x, 1.4875, o.z], R, [0, 0.5625, 0], F, CHAUD.map(v => v * 0.75), 0.75);
      for (const k of [1, -1]) frameLines(lines, o.x + F[0] * k - R[0], o.z + F[2] * k - R[2], o.x + F[0] * k + R[0], o.z + F[2] * k + R[2], 0.92, 2.05, CHAUD, 0.18);
      pool(o.x, o.z, 1.5, 0.5, CHAUD);
      const plaque = [o.x + fx * (sz + 0.012), o.z + fz * (sz + 0.012)];
      boite(solid, [plaque[0], 0.86, plaque[1]], [R[0] * 0.3, 0, R[2] * 0.3], [0, 0.03, 0], [fx * 0.012, 0, fz * 0.012], LAITON, 0.2);
      point(plaque[0] + fx * 0.012 + R[0] * 0.2, 0.86, plaque[1] + fz * 0.012 + R[2] * 0.2, col, 0.9, 0.025);
      sign([{ text: o.nom, family: S.SERIF, size: 64 }, ...enDeux(o.sous).map(t => sous(t))], [o.x + fx * (sz + 0.02), 0.6, o.z + fz * (sz + 0.02)], [fz, 0, -fx], 0.32, [1, 1, 1], { maxW: 2 * sz - 0.06 });
    } else if (o.type === "panneau") {
      // Its place is on the face of the wall (the plan's cotes are on the face; the board stands 1 cm off it).
      const px = o.x, pz = o.z;
      const half = o.l / 2, ax = o.nz !== 0 ? 1 : 0, az = o.nx !== 0 ? 1 : 0;
      const cx = px + o.nx * 0.05, cz = pz + o.nz * 0.05, x0 = cx - ax * half, x1 = cx + ax * half, z0 = cz - az * half, z1 = cz + az * half;
      // its height and its foot are the plan's (h, y: the office's panels, 1.6 m from 0.7 m under a 2.5 m ceiling), else 2.3 m from 0.85 m; the name, the line and the call
      // sit at the same fractions of the face whatever its height
      const b0 = Number.isFinite(o.y) ? o.y : 0.85, hp = Number.isFinite(o.h) && o.h > 0 ? o.h : 2.3, b1 = b0 + hp, k = hp / 2.3;
      // The habit of the panel (plan.habit_des_oeuvres.panneau): a matt board of canvas or card, a black rail lamp above it, no thread of colour; "REGARDER" is a
      // small engraved brass plate. The lamp stays under the room's ceiling (the office's is at 2.5 m).
      if (ax) box(solid, x0, b0, cz - 0.04, x1, b1, cz + 0.04, TOILE); else box(solid, cx - 0.04, b0, z0, cx + 0.04, b1, z1, TOILE);
      pool(px + o.nx * 1.2, pz + o.nz * 1.2, 2.2, 0.24, CHAUD);
      const plafond = s ? s.h : Infinity, yr = Math.min(b1 + 0.2, plafond - 0.14), demi = half * 0.8;
      box(solid, cx - ax * demi - az * 0.02, yr, cz - az * demi - ax * 0.02, cx + ax * demi + az * 0.02, yr + 0.035, cz + az * demi + ax * 0.02, FER);
      box(solid, cx + o.nx * 0.12 - 0.07, yr - 0.1, cz + o.nz * 0.12 - 0.07, cx + o.nx * 0.12 + 0.07, yr, cz + o.nz * 0.12 + 0.07, FER);
      surMur([{ text: o.nom, family: S.SERIF, size: 72 }, sous(o.sous)], px + o.nx * 0.08, b0 + 1.77 * k, pz + o.nz * 0.08, o.nx, o.nz, 0.5, [1, 1, 1]);
      plaque(ctx, px + o.nx * 0.09, b0 + 0.3 * k, pz + o.nz * 0.09, o.nx, o.nz, 0.15, 0.045, 0.012, LAITON);
      surMur([{ text: mot("REGARDER"), family: S.MONO, size: 22, weight: 500, spacing: "5px", alpha: 0.7 }], px + o.nx * 0.104, b0 + 0.3 * k + 0.0225, pz + o.nz * 0.104, o.nx, o.nz, 0.03, CHAUX);
    } else if (o.type === "cadre") {
      const px = o.x, pz = o.z;
      const w = 1.3, h = 0.9, y0 = 1.2, y1 = y0 + h, ax = o.nz !== 0 ? 1 : 0, az = o.nx !== 0 ? 1 : 0;
      const ex = px + o.nx * 0.045, ez = pz + o.nz * 0.045, a0 = [ex - ax * w / 2, ez - az * w / 2], a1 = [ex + ax * w / 2, ez + az * w / 2];
      quad(solid, [a1[0], y0, a1[1]], [a0[0], y0, a0[1]], [a0[0], y1, a0[1]], [a1[0], y1, a1[1]], [o.nx, 0, o.nz], [0.05, 0.04, 0.05], 0);
      quad(glass, [a0[0], y0, a0[1]], [a1[0], y0, a1[1]], [a1[0], y1, a1[1]], [a0[0], y1, a0[1]], [-o.nx, 0, -o.nz], col, 0.5);
      frameLines(lines, a0[0] - ax * 0.06, a0[1] - az * 0.06, a1[0] + ax * 0.06, a1[1] + az * 0.06, y0 - 0.06, y1 + 0.06, CHAUX, 0.3);
      // the cartel (plan.habit_des_oeuvres.cartel): a typed white card, 12 x 8 cm, 1.2 m up, to the right of the frame, with the name and the line under it
      cartel(ctx, px + o.nz * (w / 2 + 0.22), 1.2, pz - o.nx * (w / 2 + 0.22), o.nx, o.nz, [{ text: o.nom, family: S.SERIF, size: 64 }, sous(o.sous, 20)]);
      pool(px + o.nx * 1.0, pz + o.nz * 1.0, 1.3, 0.35, col);
    } else if (o.type === "pc" && o.ecran && o.assise) {
      const { f, d, haut } = reperePc(o), c = [o.ecran.x - f[0] * 0.015, o.ecran.y, o.ecran.z - f[1] * 0.015];
      boite(solid, [o.ecran.x + f[0] * 0.04, 1.25, o.ecran.z + f[1] * 0.04], [d[0] * 0.6, 0, d[1] * 0.6], [0, 0.32, 0], [f[0] * 0.03, 0, f[1] * 0.03], NOIR);
      boite(solid, [o.ecran.x + f[0] * 0.1, 0.87, o.ecran.z + f[1] * 0.1], [d[0] * 0.05, 0, d[1] * 0.05], [0, 0.13, 0], [f[0] * 0.05, 0, f[1] * 0.05], NOIR);
      if (ecranCanvas) images.push({ id: "ecran", canvas: ecranCanvas(col), center: c, right: [d[0], 0, d[1]], w: 1.08, h: 0.6075 });
      pool(o.ecran.x - f[0] * 1.2, o.ecran.z - f[1] * 1.2, 1.9, 0.75, col);
      point(o.ecran.x - f[0] * 0.1, 1.25, o.ecran.z - f[1] * 0.1, col, 0.18, 1.6);
      for (const h of haut) { boite(solid, [h.x, 0.85, h.z], [d[0] * 0.07, 0, d[1] * 0.07], [0, 0.11, 0], [f[0] * 0.07, 0, f[1] * 0.07], NOIR); point(h.x - f[0] * 0.08, 0.85, h.z - f[1] * 0.08, col, 0.5, 0.05); }
      // The chair, facing the screen: seat and back.
      const a = o.assise;
      boite(solid, [a.x, 0.46, a.z], [d[0] * 0.24, 0, d[1] * 0.24], [0, 0.04, 0], [f[0] * 0.25, 0, f[1] * 0.25], BOIS);
      boite(solid, [a.x - f[0] * 0.28, 0.75, a.z - f[1] * 0.28], [d[0] * 0.24, 0, d[1] * 0.24], [0, 0.25, 0], [f[0] * 0.04, 0, f[1] * 0.04], BOIS);
      cylinder(solid, a.x, a.z, 0.035, 0.06, 0.42, NOIR, 10); cylinder(solid, a.x, a.z, 0.3, 0.02, 0.06, NOIR, 12);
    } else if (o.type === "cuves" && s) {
      const rouge = token("#ff3a2a");
      bacsDe(o, s).forEach((b, i) => {
        const demi = 0.45, l = 0.27, bx = b.axe === "z" ? l : demi, bz = b.axe === "z" ? demi : l;
        box(solid, b.x - bx, 0.9, b.z - bz, b.x + bx, 0.97, b.z + bz, [0.12, 0.1, 0.12]);
        quad(glass, [b.x - bx + 0.03, 0.95, b.z - bz + 0.03], [b.x - bx + 0.03, 0.95, b.z + bz - 0.03], [b.x + bx - 0.03, 0.95, b.z + bz - 0.03], [b.x + bx - 0.03, 0.95, b.z - bz + 0.03], [0, 1, 0], rouge, 1.4);
        if (i === 1) point(b.x, 1.2, b.z, rouge, 0.5, 0.5);
      });
      pool(o.x, o.z, 3.6, 0.9, rouge);
    } else if (o.type === "pupitre") {
      // The lectern faces its reader (D170 (d) 233): the plan says on which side one reads (`lecteur`), else it is the side of the stool or of the way in.
      // `e` is the axis from the lectern toward the reader; the top slants down toward him, whichever side that is.
      const lx = o.x, lz = o.z, ecr = token("--acc-writing"), e = orientationPupitre(o, { decor: DECOR, arrivees: ARRIVEES, salleDe: dedans });
      const pt = (u, y, v) => { const [x, z] = enRepere(lx, lz, e, u, v); return [x, y, z]; };
      const bloc = (u0, u1, v0, v1, y0, y1) => { const [ax, az] = enRepere(lx, lz, e, u0, v0), [bx, bz] = enRepere(lx, lz, e, u1, v1); box(solid, Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), BOIS); };
      bloc(-0.3, 0.25, -0.28, 0.28, 0, 0.04);
      bloc(-0.1, 0.06, -0.1, 0.1, 0.04, 1.0);
      const A = pt(0.24, 0.98, -0.32), B = pt(0.24, 0.98, 0.32), Cc = pt(-0.26, 1.16, 0.32), D = pt(-0.26, 1.16, -0.32);
      quad(solid, A, B, Cc, D, [0.34 * e[0], 0.94, 0.34 * e[1]], BOIS, 0);
      line(lines, A, B, ecr, 0.5);
      const top = s ? s.h : 3.2;
      line(lines, [lx, top, lz], [lx, 1.98, lz], [0.6, 0.5, 0.45], 0.25);
      box(solid, lx - 0.12, 1.88, lz - 0.12, lx + 0.12, 1.98, lz + 0.12, [1, 0.82, 0.62], 0.9);
      point(lx, 1.86, lz, [1, 0.85, 0.7], 0.8, 0.22);
      pool(lx, lz, 2.6, 0.35, [1, 0.8, 0.62]);
    } else if (o.type === "livre") {
      pool(o.x, o.z, 1.5, 0.55, token("--acc-writing"));
    }
  }

  // ---------- Furniture: the plan's rectangles, each by what its name says ----------
  const mq = MAQUETTE;
  for (const [nom, r] of Object.entries(MEUBLES)) {
    const [x0, z0, x1, z1] = r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, s = dedans(cx, cz);
    if (mq && mq.cx >= x0 && mq.cx <= x1 && mq.cz >= z0 && mq.cz <= z1) { batirMaquette(S, ctx); continue; }
    if (/^rayons/.test(nom)) { rayons(r, s); continue; }
    if (/radiateur/.test(nom)) { box(solid, x0, 0.05, z0, x1, 0.65, z1, NOIR); line(lines, [x0, 0.66, z0], [x0, 0.66, z1], gold, 0.3); continue; }
    if (/tronc/.test(nom)) { cylinder(solid, cx, cz, Math.min(x1 - x0, z1 - z0) / 2, 0, 3.4, BOIS, 12); continue; }
    if (/tour/.test(nom)) { box(solid, x0, 0, z0, x1, 0.52, z1, NOIR); point(x0 - 0.01, 0.3, cz, s ? lumiere(s) : accent, 0.7, 0.07); continue; }
    if (/bureau/.test(nom)) {
      box(solid, x0, 0.7, z0, x1, 0.74, z1, NOIR);
      if (x1 - x0 >= z1 - z0) { box(solid, x0, 0, z0, x1, 0.7, z0 + 0.04, NOIR); box(solid, x0, 0, z1 - 0.04, x1, 0.7, z1, NOIR); }
      else { box(solid, x0, 0, z0, x0 + 0.04, 0.7, z1, NOIR); box(solid, x1 - 0.04, 0, z0, x1, 0.7, z1, NOIR); }
      line(lines, [x0, 0.742, z0], [x0, 0.742, z1], s ? lumiere(s) : accent, 0.45);
      continue;
    }
    box(solid, x0, 0, z0, x1, 0.9, z1, NOIR);                                  // a bench, a worktable: a dark block with a lit edge
    line(lines, [x1 + 0.002, 0.9, z0], [x1 + 0.002, 0.9, z1], s ? lumiere(s) : accent, 0.5);
  }
  /** A bookcase against the wall it stands nearest to: its back, its uprights, its planks. */
  function rayons([x0, z0, x1, z1], s) {
    const d = s ? [x0 - s.x0, s.x1 - x1, z0 - s.z0, s.z1 - z1] : [0, 1, 1, 1], k = d.indexOf(Math.min(...d)), alongX = x1 - x0 > z1 - z0, ecr = token("--acc-writing");
    if (k === 0) box(solid, x0, 0, z0, x0 + 0.04, 2.66, z1, BOIS);
    if (k === 1) box(solid, x1 - 0.04, 0, z0, x1, 2.66, z1, BOIS);
    if (k === 2) box(solid, x0, 0, z0, x1, 2.66, z0 + 0.04, BOIS);
    if (k === 3) box(solid, x0, 0, z1 - 0.04, x1, 2.66, z1, BOIS);
    const L = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 1.4));
    for (let i = 0; i <= n; i++) { const t = i / n; if (alongX) { const x = x0 + t * (x1 - x0); box(solid, x - 0.02, 0, z0, x + 0.02, 2.66, z1, BOIS); } else { const z = z0 + t * (z1 - z0); box(solid, x0, 0, z - 0.02, x1, 2.66, z + 0.02, BOIS); } }
    for (const y of ETAGERES) {
      box(solid, x0, y - 0.025, z0, x1, y, z1, BOIS);
      if (k === 0) line(lines, [x1 + 0.003, y, z0], [x1 + 0.003, y, z1], ecr, 0.24);
      if (k === 1) line(lines, [x0 - 0.003, y, z0], [x0 - 0.003, y, z1], ecr, 0.24);
      if (k === 2) line(lines, [x0, y, z1 + 0.003], [x1, y, z1 + 0.003], ecr, 0.24);
      if (k === 3) line(lines, [x0, y, z0 - 0.003], [x1, y, z0 - 0.003], ecr, 0.24);
    }
  }

  // ---------- Decor: each kind of the plan has its shape (dessinerDecor) ----------
  for (const d of DECOR) dessinerDecor(ctx, d);
}

// ====================================================================================================================================
// Step 4, lot A (D170 (d) 260 to 264)
// ====================================================================================================================================

// ---------- The materials, and what changes with the hour ----------
const CHAUD = [1, 0.82, 0.62];                   // the light of a lamp
const CHAUX = [0.66, 0.62, 0.55];                // lime: engraved letters, a typed card
const TOILE = [0.17, 0.15, 0.13];                // a matt board of canvas or card
const CARTON = [0.34, 0.32, 0.28];               // the white card of a cartel, in this dark
const ROUGE_LAMPE = "#ff3a2a";                   // a lamp that lights a darkroom (the plan's room light)
const { PIERRE, BRONZE, LAITON, FER, FONTE, ZINC, PORCELAINE, CHENE } = MATIERES;
const ECLAT_DES_PERLES = { core: 0.12, noyau: 1, code: 1, future: 0.08, vision: 0.5, inscrit: 0.22 };   // the lit state of a bead of the map, by kind (habit: carte)
const TITRE_DU_HALL = ["YOSULJIN", mot("LE MUSÉE · ENTRE LES MONDES")];       // the two inscriptions of the hall that the plan describes in a note only
const GRAVURE_DU_PASSAGE = ["世界之間"];
const HANZI = '"Yosuljin Hanzi", serif';

/** What a drawn thing does with the hour: FIXE never changes; SOIR follows the lamps; FENETRE, VERRIERE and CIEL take the sky's colour; ETOILE the stars. */
export const REGIME = { FIXE: 0, SOIR: 1, FENETRE: 2, VERRIERE: 3, CIEL: 4, ETOILE: 5, BRAS: 6 };   // BRAS: the arm of the model-maker's lamp (moved by rendu.lampe, never recoloured)
/** The rooms whose lamps follow the evening: the hall and the gallery at the "clac", the courtyard's lamp posts with the night, ...; the others (the office, the
 *  library, the darkroom, the vestibule) are lit from the start: the plan says "le bureau et la bibliothèque sont allumés dès le départ". */
const SALLES_TOUJOURS_ALLUMEES = new Set(["vestibule", "photographie", "jeux", "ecriture"]);
/** Does this space light its lamps with the evening? It sees the sky (a window, a skylight, or it is open to it), is not one of those lit from the start, has no light of its own (the red). */
export const salleDuSoir = s => !!s && !SALLES_TOUJOURS_ALLUMEES.has(s.id) && !s.lumiere
  && (s.genre === "exterieur" || VERRIERES.some(v => v.salle === s.id) || FENETRES.some(f => f.salle === s.id));
const FLAQUES_MAX = 16;                          // a floor reads 16 pools of light at most (rendu.js)

/** The state of the drawing for a call of batirPlan: where each thing goes (a fixed one in the arrays of rendu.js, an hour-bound one in S.vivant). */
function contexte(S) {
  const V = S.vivant || null, parId = new Map(SALLES.map(s => [s.id, s])), compte = new Map();
  const salleProche = (x, z) => SALLES.find(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1)
    || SALLES.reduce((best, s) => { const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); return !best || d < best.d ? { s, d } : best; }, null).s;
  const ctx = {
    S, V, parId, solid: S.solid, glass: S.glass, lines: S.lines,
    /** Writes what `fn(array)` pushes into the layer `couche` ("solid" | "glass" | "points") under `regime`. */
    ecrire(couche, regime, fn) {
      if (!V || regime === REGIME.FIXE) { fn(S[couche]); return; }
      const arr = V[couche], n0 = arr.length, pas = couche === "points" ? 8 : 10, regs = V.regimes[couche];
      fn(arr);
      for (let i = (arr.length - n0) / pas; i > 0; i--) regs.push(regime);
    },
    point(x, y, z, col, a, s, regime = REGIME.FIXE) { ctx.ecrire("points", regime, arr => arr.push(x, y, z, col[0], col[1], col[2], a, s)); },
    verre(a, b, c, d, n) { ctx.ecrire("glass", REGIME.FENETRE, arr => quad(arr, a, b, c, d, n, CIEL, 0.5)); },
    regimeDe: s => (salleDuSoir(s) ? REGIME.SOIR : REGIME.FIXE),
    /** A pool of light on a floor; \`groupe\` ("soir" | "jour") says which hour it follows. Refused (false) when its space already has 16. */
    flaque(x, z, r, k, col, groupe) {
      const id = salleProche(x, z).id, n = compte.get(id) || 0;
      if (n >= FLAQUES_MAX) return false;
      compte.set(id, n + 1); S.pool(x, z, r, k, col, groupe);
      return true;
    },
    salleDe: salleProche,
  };
  return ctx;
}

// ---------- Small helpers ----------
/** The axis, from the wall a flat thing stands on, into its room: across the thin side of its box, toward the room's middle. */
function versLaSalle(d, s) {
  const mx = s ? (s.x0 + s.x1) / 2 : d.x, mz = s ? (s.z0 + s.z1) / 2 : d.z;
  return (d.d || 1) <= (d.w || 1) ? [0, Math.sign(mz - d.z) || 1] : [Math.sign(mx - d.x) || 1, 0];
}
/** A small plate flat on a wall (or a board) facing (nx, nz): its back at (x, z), `long` along the wall, `haut` high from `y`, `ep` thick. */
function plaque(ctx, x, y, z, nx, nz, long, haut, ep, col) {
  const ax = nz !== 0 ? 1 : 0, az = nx !== 0 ? 1 : 0;
  box(ctx.solid, x - ax * long / 2 + Math.min(0, nx) * ep, y, z - az * long / 2 + Math.min(0, nz) * ep, x + ax * long / 2 + Math.max(0, nx) * ep, y + haut, z + az * long / 2 + Math.max(0, nz) * ep, col, 0.15);
}
/** The typed white card of a work (plan.habit_des_oeuvres.cartel): 12 x 8 cm centred on (x, y, z), flat on the wall that faces (nx, nz), the texts on it. */
function cartel(ctx, x, y, z, nx, nz, textes) {
  const ax = nz !== 0 ? 1 : 0, az = nx !== 0 ? 1 : 0, S = ctx.S, dx = ax * 0.06, dz = az * 0.06;
  const ex = x + nx * 0.012, ez = z + nz * 0.012;
  quad(ctx.solid, [ex + dx, y - 0.04, ez + dz], [ex - dx, y - 0.04, ez - dz], [ex - dx, y + 0.04, ez - dz], [ex + dx, y + 0.04, ez + dz], [nx, 0, nz], CARTON, 0.55);
  S.surMur(textes, ex + nx * 0.003, y, ez + nz * 0.003, nx, nz, 0.07, [1, 0.97, 0.9], { maxW: 0.11 });
}
/** A ring of floor between two radii (a grating, a coil), flat at height y. */
function anneau(out, cx, cz, r0, r1, y, col, seg = 48, e = 0) {
  for (let i = 0; i < seg; i++) {
    const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    quad(out, [cx + r0 * ca, y, cz + r0 * sa], [cx + r0 * cb, y, cz + r0 * sb], [cx + r1 * cb, y, cz + r1 * sb], [cx + r1 * ca, y, cz + r1 * sa], [0, 1, 0], col, e);
  }
}
/** A bare tree's twigs: lines from half the height up, branches then twigs, never above `hauteur` (the same drawing at any scale). */
function brindilles(out, x, y0, z, hauteur, graine, col, k) {
  let g = graine;
  const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647, TAU = Math.PI * 2;
  const L = hauteur * 0.32, pied = y0 + hauteur * 0.5, plafond = y0 + hauteur;
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + hasard() * 0.8, el = 0.55 + hasard() * 0.5;
    const bx = x + Math.cos(a) * L * Math.cos(el), by = Math.min(plafond, pied + Math.sin(el) * L), bz = z + Math.sin(a) * L * Math.cos(el);
    line(out, [x, pied, z], [bx, by, bz], col, k);
    for (let j = 0; j < 3; j++) {
      const a2 = a + (j - 1) * 0.7 + (hasard() - 0.5) * 0.3, el2 = el + (hasard() - 0.3) * 0.5, l2 = L * 0.55;
      line(out, [bx, by, bz], [bx + Math.cos(a2) * l2 * Math.cos(el2), Math.min(plafond, by + Math.sin(el2) * l2), bz + Math.sin(a2) * l2 * Math.cos(el2)], col, k * 0.8);
    }
  }
}
/** The height of the surface under a small thing at (x, z): the furniture it stands on (a desk 0.74 m, else a bench 0.9 m), else the lintel of a door it sits over, else the floor. */
function surfaceSous(x, z) {
  for (const [nom, r] of Object.entries(MEUBLES)) if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return /bureau/.test(nom) ? 0.74 : 0.9;
  const p = GRAPHE.portes.find(q => Math.hypot(q.mx - x, q.mz - z) < 0.6);
  return p ? p.haut + 0.05 : 0;
}

// ---------- Decor: one shape per kind ----------
const DESSIN = {};

/** An engraving (plan: `texte` [name, line] and `lettres_cm` [name, line] in cm; the hall's two, written in a note only, are the title and the characters over the passage door). */
DESSIN.inscription = (ctx, d, s) => {
  const S = ctx.S, n = versLaSalle(d, s), r = reperer(d, n), y0 = Number.isFinite(d.y) ? d.y : 1.2;
  const texte = Array.isArray(d.texte) && d.texte.length ? d.texte : (d.h >= 1 ? TITRE_DU_HALL : GRAVURE_DU_PASSAGE);
  const lc = Array.isArray(d.lettres_cm) && d.lettres_cm.length ? d.lettres_cm : null, hanzi = /[　-鿿]/.test(texte[0]);
  let lignes, h;
  if (lc) {      // the letters are `lettres_cm` high (a capital is 0.72 of its em): 100 px for the name, the line in proportion; the sign is as high as its picture
    const g1 = 100, g2 = texte[1] ? Math.max(20, Math.round(g1 * (lc[1] || lc[0] / 2) / lc[0])) : 0;
    lignes = [S.titre(texte[0], g1)]; if (texte[1]) lignes.push(S.sous(texte[1], g2));
    h = ((g1 + g2) * 1.25 + 24) * lc[0] / 7200;
  } else if (hanzi) { lignes = [{ text: texte[0], family: HANZI, size: 120 }]; h = d.h * 0.9; }
  else { lignes = [S.titre(texte[0], 120), { text: texte[1], family: S.MONO, size: 26, weight: 500, spacing: "6px", alpha: 0.8 }]; h = d.h * 0.9; }
  const [px, pz] = r.pos(0, r.epais);
  S.surMur(lignes, px, y0 + d.h / 2, pz, n[0], n[1], h, CHAUX, { maxW: r.longueur, faible: hanzi });
};

/** The stone bench under the sky: a seat and a back leaning away from the sitter by the plan's slope (35 degrees), the sitter looking up at the disc. */
DESSIN["banc-du-ciel"] = (ctx, d) => {
  const as = (PLAN.assises || []).find(q => Math.hypot(q.x - d.x, q.z - d.z) < 0.5), yaw = as && Number.isFinite(as.yaw) ? as.yaw : 0;
  const surX = d.w >= d.d, thin = surX ? d.d : d.w, long = surX ? d.w : d.d;
  const sg = surX ? (Math.sign(-Math.cos(yaw)) || 1) : (Math.sign(-Math.sin(yaw)) || 1);          // the sitter looks toward +sg across the thin side
  const arriere = surX ? [0, -sg] : [-sg, 0], T = 0.06, H = 0.7, pente = (Number.isFinite(d.y_dossier_deg) ? d.y_dossier_deg : 35) * Math.PI / 180;
  box(ctx.solid, d.x - d.w / 2, 0, d.z - d.d / 2, d.x + d.w / 2, d.h, d.z + d.d / 2, PIERRE);
  const pied = [d.x + arriere[0] * (thin / 2 - T / 2), d.z + arriere[1] * (thin / 2 - T / 2)];       // the back leans away from the sitter, from the seat's back edge
  const ax = surX ? [long / 2, 0, 0] : [0, 0, long / 2];
  const haut = [arriere[0] * Math.sin(pente) * H / 2, Math.cos(pente) * H / 2, arriere[1] * Math.sin(pente) * H / 2];
  const az = [-arriere[0] * Math.cos(pente) * T / 2, Math.sin(pente) * T / 2, -arriere[1] * Math.cos(pente) * T / 2];
  boite(ctx.solid, [pied[0] + haut[0], d.h + haut[1], pied[1] + haut[2]], ax, haut, az, PIERRE);
};

/** The bronze ring under the sky's disc (5.2 m across): a grating you can walk on, and the rain falls through. */
DESSIN["grille-eau"] = (ctx, d) => {
  const R = Math.min(d.w, d.d) / 2, r0 = R - 0.42, y = Math.max(d.h, 0.02);
  anneau(ctx.solid, d.x, d.z, r0, R, y, BRONZE, 48, 0.12);
  circle(ctx.lines, d.x, y + 0.004, d.z, (R + r0) / 2, LAITON, 0.3, 48);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; line(ctx.lines, [d.x + Math.cos(a) * r0, y + 0.004, d.z + Math.sin(a) * r0], [d.x + Math.cos(a) * R, y + 0.004, d.z + Math.sin(a) * R], BRONZE.map(v => v * 1.6), 0.22); }
};

DESSIN.meneau = (ctx, d) => dessinerMeneau(ctx, d);
DESSIN.seuil = (ctx, d) => dessinerSeuil(ctx, d);
DESSIN["cadre-porte"] = (ctx, d, s) => dessinerPorteVitree(ctx, d, versLaSalle(d, s));
DESSIN["porte-fermee"] = (ctx, d, s) => dessinerPorteFermee(ctx, d, versLaSalle(d, s));
DESSIN.placard = (ctx, d, s) => dessinerPlacard(ctx, d, versLaSalle(d, s));

/** The colour of a lamp: the light of the room it lights; a small lamp over a door, the light of the room beyond it (the darkroom's red). */
function teinteDeLampe(ctx, d, s) {
  const S = ctx.S;
  if (s && s.lumiere) return S.token(s.lumiere);
  const p = GRAPHE.portes.find(q => Math.hypot(q.mx - d.x, q.mz - d.z) < 1);
  const autre = p && ctx.parId.get(p.de === d.salle ? p.vers : p.de);
  return autre && autre.lumiere ? S.token(autre.lumiere) : CHAUD;
}
/** A lamp (`lampe`), a hanging lamp (`suspension`) or a lamp post (`lampadaire`). `h` is the height the plan puts it at; a small lamp (0.5 m or less) stands on what is under it. */
function luminaire(ctx, d, s) {
  if (OEUVRES.some(o => o.type === "pupitre" && Math.hypot(o.x - d.x, o.z - d.z) < 0.4)) return;     // the lectern carries its own lamp (drawn with the work)
  const regime = ctx.regimeDe(s), col = teinteDeLampe(ctx, d, s), w = d.w || 0.2, p = d.d || 0.2, h = d.h;
  const x0 = d.x - w / 2, x1 = d.x + w / 2, z0 = d.z - p / 2, z1 = d.z + p / 2;
  const fixe = (couche, fn) => ctx.ecrire(couche, REGIME.FIXE, fn);
  let bas, haut;
  if (d.type === "lampadaire") {
    haut = h; bas = h - 0.4;
    fixe("solid", a => { cylinder(a, d.x, d.z, 0.13, 0, 0.22, FONTE, 10); cylinder(a, d.x, d.z, 0.04, 0.22, bas, FONTE, 8); });
  } else if (Number.isFinite(d.y)) { bas = d.y; haut = d.y + Math.min(h, 0.3); }
  else if (h > 0.5) {
    haut = h; bas = h - 0.3;
    if (d.type === "suspension" || d.suspendue) line(ctx.lines, [d.x, s ? s.h : h + 0.5, d.z], [d.x, haut, d.z], [0.6, 0.5, 0.45], 0.25);
  } else { bas = surfaceSous(d.x, d.z); haut = bas + h; }
  ctx.ecrire("solid", regime, a => box(a, x0, bas, z0, x1, haut, z1, col, 0.9));
  ctx.point(d.x, haut - 0.12 * Math.min(1, (haut - bas) / 0.3), d.z, col, 0.8, 0.22, regime);
  ctx.point(d.x, haut - 0.2 * Math.min(1, (haut - bas) / 0.3), d.z, col, 0.18, 2.0, regime);
  if (d.type !== "suspension") ctx.flaque(d.x, d.z, 2.6, 0.35, col, regime === REGIME.SOIR ? "soir" : undefined);      // (a hanging lamp has no pool of its own: the floor reads 16 at most)
};
DESSIN.lampe = DESSIN.suspension = DESSIN.lampadaire = luminaire;

/** A rail of spotlights: the track at the height the plan puts it, a spot every metre or so, each with a glow in the evening. */
DESSIN.rail = (ctx, d, s) => {
  const regime = ctx.regimeDe(s), along = d.d > d.w, L = along ? d.d : d.w, n = Math.max(2, Math.min(12, Math.round(L / 1.1))), h = d.h;
  if (along) box(ctx.solid, d.x - 0.025, h - 0.04, d.z - L / 2, d.x + 0.025, h, d.z + L / 2, FER); else box(ctx.solid, d.x - L / 2, h - 0.04, d.z - 0.025, d.x + L / 2, h, d.z + 0.025, FER);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5, px = along ? d.x : d.x + t * L, pz = along ? d.z + t * L : d.z;
    box(ctx.solid, px - 0.05, h - 0.2, pz - 0.05, px + 0.05, h - 0.04, pz + 0.05, FER);
    ctx.point(px, h - 0.2, pz, CHAUD, 0.5, 0.1, regime);
  }
};

DESSIN.radio = (ctx, d, s) => {
  const y = Number.isFinite(d.y) ? d.y : 0.75;
  box(ctx.solid, d.x - d.w / 2, y, d.z - d.d / 2, d.x + d.w / 2, y + d.h, d.z + d.d / 2, CHENE);
  ctx.point(d.x + d.w * 0.18, y + d.h * 0.55, d.z - d.d / 2 - 0.003, CHAUD, 0.5, 0.03);              // the dial
  line(ctx.lines, [d.x - d.w / 2, y + d.h + 0.002, d.z - d.d / 2], [d.x + d.w / 2, y + d.h + 0.002, d.z - d.d / 2], LAITON, 0.2);
};
DESSIN.grille = (ctx, d, s) => {
  const n = versLaSalle(d, s), r = reperer(d, n), y0 = Number.isFinite(d.y) ? d.y : 0, L = r.longueur / 2;
  r.bloc(ctx.solid, -L, L, 0, r.epais, y0, y0 + d.h, LAITON, 0.1);
  for (let i = 1; i <= 3; i++) { const a = r.pos(-L, r.epais + 0.003), b = r.pos(L, r.epais + 0.003), y = y0 + d.h * i / 4; line(ctx.lines, [a[0], y, a[1]], [b[0], y, b[1]], FER, 0.5); }
};
DESSIN["descente-eau"] = (ctx, d) => {
  const y0 = Number.isFinite(d.y) ? d.y : 0, r = Math.max(d.w, d.d) / 2;
  cylinder(ctx.solid, d.x, d.z, r, y0, y0 + d.h, ZINC, 10);
  for (let y = y0 + 1.2; y < y0 + d.h - 0.2; y += 2.5) cylinder(ctx.solid, d.x, d.z, r + 0.02, y, y + 0.05, FONTE, 10);
};
DESSIN.regard = (ctx, d) => {
  const r = Math.max(d.w, d.d) / 2;
  cylinder(ctx.solid, d.x, d.z, r, 0, Math.max(d.h, 0.015), FONTE, 16);
  circle(ctx.lines, d.x, Math.max(d.h, 0.015) + 0.003, d.z, r * 0.65, ZINC, 0.3, 16);
};
DESSIN.interrupteur = (ctx, d) => {
  const y = Number.isFinite(d.y) ? d.y : 1.2;
  box(ctx.solid, d.x - d.w / 2, y, d.z - d.d / 2, d.x + d.w / 2, y + d.h, d.z + d.d / 2, PORCELAINE, 0.1);
};
DESSIN.tuyau = (ctx, d) => {
  const R = Math.min(d.w, d.d) / 2, vert = [0.05, 0.11, 0.07], pas = d.h / 3;
  for (let i = 0; i < 3; i++) anneau(ctx.solid, d.x, d.z, R * 0.45 + (i % 2) * 0.02, R + (i % 2) * 0.01, pas * (i + 1), vert, 16);
  cylinder(ctx.solid, d.x, d.z, R * 0.45, 0, d.h, vert, 8);
};
/** The model-maker's lamp on its arm, clamped at the corner of the table: a heavy foot, a pole, an arm reaching over the table, a head that lights it. */
DESSIN["lampe-a-bras"] = (ctx, d, s) => {
  const regime = ctx.regimeDe(s), tx = MAQUETTE.cx - d.x, tz = MAQUETTE.cz - d.z, L = Math.hypot(tx, tz) || 1, ux = tx / L, uz = tz / L, h = d.h;
  cylinder(ctx.solid, d.x, d.z, 0.13, 0, 0.04, FONTE, 12);
  cylinder(ctx.solid, d.x, d.z, 0.018, 0.04, h * 0.72, FER, 6);
  const fin = [d.x + ux * 0.7, h - 0.03, d.z + uz * 0.7], deb = [d.x, h * 0.72, d.z];
  const mil = [(fin[0] + deb[0]) / 2, (fin[1] + deb[1]) / 2, (fin[2] + deb[2]) / 2];
  // The arm and the head swing about the pole (D170 (d) 261, rendu.lampe(i, heure)): with hour-bound arrays they go there, and their range is kept.
  const V = ctx.V, a0 = V ? [V.regimes.solid.length, V.regimes.points.length] : null, tete = V ? REGIME.SOIR : regime;
  ctx.ecrire("solid", V ? REGIME.BRAS : REGIME.FIXE, a => boite(a, mil, [(fin[0] - deb[0]) / 2, (fin[1] - deb[1]) / 2, (fin[2] - deb[2]) / 2], [0, 0.014, 0], [-uz * 0.014, 0, ux * 0.014], FER));
  ctx.ecrire("solid", tete, a => box(a, fin[0] - 0.08, h - 0.12, fin[2] - 0.08, fin[0] + 0.08, h, fin[2] + 0.08, CHAUD, 0.9));
  ctx.point(fin[0], h - 0.14, fin[2], CHAUD, 0.8, 0.2, tete);
  if (V) V.bras = { px: d.x, pz: d.z, solid: [a0[0], V.regimes.solid.length], points: [a0[1], V.regimes.points.length] };
};
/** The flat concrete awning along a wall, over a door: a slab at the top of its height and two slim posts at its free edge (the plan gives it a height and no foot: it is not a block). */
DESSIN.auvent = (ctx, d) => {
  const x0 = d.x - d.w / 2, x1 = d.x + d.w / 2, z0 = d.z - d.d / 2, z1 = d.z + d.d / 2, mur = c => MURS_DETAIL.some(m => m.axe === "h" && Math.abs(m.c - c) < 0.7 && d.x >= m.a - 1e-6 && d.x <= m.b + 1e-6);
  const murAuNord = mur(z0), libre = murAuNord ? z1 : z0, sens = murAuNord ? -1 : 1;
  box(ctx.solid, x0, d.h - 0.2, z0, x1, d.h, z1, [0.17, 0.165, 0.17]);
  for (const px of [x0 + 0.1, x1 - 0.1]) box(ctx.solid, px - 0.06, 0, libre + sens * 0.12 - 0.06, px + 0.06, d.h - 0.2, libre + sens * 0.12 + 0.06, [0.14, 0.135, 0.14]);
  line(ctx.lines, [x0, d.h - 0.2 - 0.002, libre], [x1, d.h - 0.2 - 0.002, libre], [0.4, 0.38, 0.4], 0.2);
};
/** The two bare trees (the plane tree of the courtyard, the cherry of the garden): a trunk, then branches and twigs. */
DESSIN.platane = DESSIN.cerisier = (ctx, d) => {
  const r = Math.max(0.12, Math.min(d.w, d.d) * 0.45), h = d.h, bois = [0.09, 0.07, 0.065];
  cylinder(ctx.solid, d.x, d.z, r, 0, h * 0.28, bois, 10); cylinder(ctx.solid, d.x, d.z, r * 0.6, h * 0.28, h * 0.52, bois, 8);
  brindilles(ctx.lines, d.x, 0, d.z, h, 5 + Math.round(d.x * 13 + d.z * 7), [0.4, 0.33, 0.28], 0.45);
};

// What the plan's kinds without a shape of their own are: wood, a dark block, a flat line on the floor (the first drawing, kept).
const BOIS_DE = new Set(["banc", "table", "chaise", "echelle", "tabouret", "patere", "chariot", "panneau-liege"]);
const ROND = new Set(["plante", "bassin", "tube", "porte-parapluie", "arrosoir", "tasse", "pompe"]);

/** Draws one decor of the plan: its own shape when it has one, else a simple volume. */
function dessinerDecor(ctx, d) {
  const S = ctx.S, s = ctx.parId.get(d.salle), hue = s ? S.lumiere(s) : S.token("--accent");
  const yb = Number.isFinite(d.y) ? d.y : 0, w = d.w || 1, p = d.d || 1, h = d.h ?? 1, x0 = d.x - w / 2, z0 = d.z - p / 2, x1 = d.x + w / 2, z1 = d.z + p / 2;
  const { BOIS, NOIR, SOCLE } = S.couleurs;
  if (DESSIN[d.type]) { DESSIN[d.type](ctx, { ...d, w, d: p, h }, s); return; }
  if (h <= 0.05) {                                                           // flat on the floor: a rug, a drain, a notebook
    rectLines(ctx.lines, x0, z0, x1, z1, 0.012, hue, d.type === "drain" ? 0.2 : 0.3);
    if (d.type === "tapis") quad(ctx.glass, [x0, 0.01, z0], [x0, 0.01, z1], [x1, 0.01, z1], [x1, 0.01, z0], [0, 1, 0], hue, 0.12);
  } else if (d.type === "plante") {                                          // a plant: a trunk and a crown of leaves in the light
    cylinder(ctx.solid, d.x, d.z, Math.min(w, p) * 0.06, 0, h * 0.55, BOIS, 8);
    let g = 5 + Math.round(d.x * 13 + d.z * 7);
    const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 40; i++) ctx.point(d.x + (hasard() - 0.5) * w, h * 0.55 + hasard() * h * 0.45, d.z + (hasard() - 0.5) * p, [0.5, 0.8, 0.5], 0.5, 0.2);
  } else if (d.type === "fil") {                                             // a line to dry prints on
    line(ctx.lines, [x0, h, d.z], [x1, h, d.z], [0.9, 0.75, 0.7], 0.32);
  } else if (ROND.has(d.type)) {
    cylinder(ctx.solid, d.x, d.z, Math.min(w, p) / 2, yb, yb + h, d.type === "bassin" ? SOCLE : BOIS_DE.has(d.type) ? BOIS : NOIR, 12);
    if (d.type === "bassin") quad(ctx.glass, [x0 + 0.1, h + 0.001, z0 + 0.1], [x0 + 0.1, h + 0.001, z1 - 0.1], [x1 - 0.1, h + 0.001, z1 - 0.1], [x1 - 0.1, h + 0.001, z0 + 0.1], [0, 1, 0], CIEL, 0.5);
  } else {
    box(ctx.solid, x0, yb, z0, x1, yb + h, z1, BOIS_DE.has(d.type) ? BOIS : NOIR);
  }
}

/** For the tests: one decor of the plan drawn alone into the arrays of `S` (the same as in batirPlan). */
export function dessinerUnDecor(S, d) { dessinerDecor(contexte(S), d); }

// ---------- The model of Mondes, built from the plan ----------
/**
 * The museum at the plan's scale on its table (D170 (d) 262): the walls extruded to their true height, cut for the windows and the lintels of the doors, the
 * floors in their light, the courtyard and the garden without a roof, the two bare trees in twigs; the table of the plan (batiment.js MAQUETTE.table) and its
 * four legs. The visitor and AlmaS are the two points of light that rendu.js moves on it. Nothing leaves the table.
 */
export function batirMaquette(S, ctx = contexte(S)) {
  const { solid, glass, lines } = S, mq = MAQUETTE, k = mq.echelle, y = mq.y, T = mq.table;
  if (!T) return;
  const [tx0, tz0, tx1, tz1] = T.rect, { NOIR, SOCLE } = S.couleurs, accent = S.token("--accent"), sakura = S.token("--sakura");
  const salleTable = SALLES.find(e => mq.cx >= e.x0 && mq.cx <= e.x1 && mq.cz >= e.z0 && mq.cz <= e.z1), teinteTable = salleTable ? S.lumiere(salleTable) : accent;
  const parId = ctx.parId, dehors = id => { const e = parId.get(id); return !!e && e.genre === "exterieur"; };
  // the table: a top 4 cm thick and four legs
  box(solid, tx0, y - 0.04, tz0, tx1, y, tz1, NOIR);
  for (const [lx, lz] of [[tx0 + 0.08, tz0 + 0.08], [tx1 - 0.14, tz0 + 0.08], [tx0 + 0.08, tz1 - 0.14], [tx1 - 0.14, tz1 - 0.14]]) box(solid, lx, 0, lz, lx + 0.06, y - 0.04, lz + 0.06, SOCLE);
  rectLines(lines, tx0, tz0, tx1, tz1, y + 0.001, teinteTable, 0.5);
  // the floors, each in its light
  for (const e of SALLES) {
    const [ax, az] = enMaquette(e.x0, e.z0), [bx, bz] = enMaquette(e.x1, e.z1), col = S.lumiere(e);
    quad(glass, [ax, y + 0.001, az], [ax, y + 0.001, bz], [bx, y + 0.001, bz], [bx, y + 0.001, az], [0, 1, 0], col, 0.3);
    rectLines(lines, ax, az, bx, bz, y + 0.002, col, 0.35);
  }
  // the walls, to scale, with the windows cut and the lintels of the doors
  for (const m of MURS_DETAIL) {
    const col = m.salles.some(dehors) ? [0.2, 0.15, 0.17] : [0.16, 0.12, 0.2], e = m.e * k;
    const seg = (a, b, y0, y1) => {
      if (b - a < 1e-6 || y1 - y0 < 1e-6) return;
      const [ax, az] = m.axe === "h" ? enMaquette(a, m.c) : enMaquette(m.c, a), [bx, bz] = m.axe === "h" ? enMaquette(b, m.c) : enMaquette(m.c, b);
      wall(solid, ax, az, bx, bz, y + y0 * k, y + y1 * k, e, col);
    };
    let cur = m.a;
    for (const f of FENETRES.filter(q => q.axe === m.axe && Math.abs(q.c - m.c) < 1e-6 && q.a >= m.a - 1e-6 && q.b <= m.b + 1e-6).sort((p, q) => p.a - q.a)) {
      seg(cur, f.a, 0, m.haut); seg(f.a, f.b, 0, f.allege); seg(f.a, f.b, Math.min(f.haut, m.haut), m.haut); cur = f.b;
    }
    seg(cur, m.b, 0, m.haut);
    const [ax, az] = enMaquette(m.seg[0], m.seg[1]), [bx, bz] = enMaquette(m.seg[2], m.seg[3]);
    line(lines, [ax, y + m.haut * k + 0.002, az], [bx, y + m.haut * k + 0.002, bz], sakura, 0.3);
  }
  for (const q of GRAPHE.portes) {
    const H = Math.max(...[q.de, q.vers].map(id => { const e = parId.get(id); return e ? e.h : 0; }));
    if (H > q.haut) { const [ax, az] = enMaquette(q.x0, q.z0), [bx, bz] = enMaquette(q.x1, q.z1); wall(solid, ax, az, bx, bz, y + q.haut * k, y + H * k, q.e * k, [0.16, 0.12, 0.2]); }
  }
  for (const c of CLOISONS) { const [ax, az] = enMaquette(c.x0, c.z0), [bx, bz] = enMaquette(c.x1, c.z1); wall(solid, ax, az, bx, bz, y, y + 2.6 * k, c.e * k, [0.16, 0.12, 0.2]); }
  // the two bare trees, in twigs
  for (const d of DECOR) if (d.type === "platane" || d.type === "cerisier") {
    const [px, pz] = enMaquette(d.x, d.z);
    line(lines, [px, y, pz], [px, y + d.h * 0.5 * k, pz], [0.4, 0.33, 0.28], 0.5);
    brindilles(lines, px, y, pz, d.h * k, 5 + Math.round(d.x * 13 + d.z * 7), [0.4, 0.33, 0.28], 0.5);
  }
  ctx.flaque(mq.cx, mq.cz, 2.4, 0.5, teinteTable);
}

// ---------- The sky: a state the page hands in ----------
const HEURE = { FOND: 0.6, SOLEIL: 0.4, JOUR_BLEU: 0.4, JOUR_LAMPES: 0.08 };    // how much of the sky enters the dark museum's fog; the sun's weight on the walls; the day left in blue hour and in lamplight
const FOND_PAR_DEFAUT = [6 / 255, 4 / 255, 11 / 255];
const lerp = (a, b, t) => a + (b - a) * t;
const COUCHES = ["solid", "glass", "points"];

/**
 * The state of the sky for the drawing at tier 0, and what it does to it (D170 (d) 261). \`vivant\` is the S.vivant that batirPlan filled (the lamps, the panes, the
 * stars: apart, with the regime of each vertex); the arrays are copied once, here, and rewritten IN PLACE by \`ciel(etat)\`, which allocates nothing.
 *   etat = { phase: 0..3, poids: [jour, bleu, lampes] (sum 1), soleil: { dir: [x, y, z], intensite }, zenith: [r, g, b], horizon: [r, g, b] (linear), etoiles: 0..1,
 *           pluie: 0..1, lampes: 0..1 }
 * It sets: \`fond\` (the clear colour), \`brume\` (the fog), \`soleil\` (the direction toward the sun) and \`soleilCol\` (its colour, already weighed), \`ambiance\` (a factor per
 * channel on the walls' own light), \`jour\` and \`lampes\` (0..1: the weights of the pools of light), and the three arrays \`solid\`, \`glass\`, \`points\` (what the
 * hour binds), each with its \`sale\` flag. \`ciel(etat)\` returns whether anything changed.
 */
export function creerCiel(vivant, base = {}) {
  const V = vivant || { solid: [], glass: [], points: [], regimes: { solid: [], glass: [], points: [] } };
  const fond0 = base.fond || FOND_PAR_DEFAUT, brume0 = base.brume || fond0;
  const C = {
    fond: Float64Array.from(fond0), brume: Float64Array.from(brume0), soleil: Float64Array.from([0, 1, 0]), soleilCol: new Float64Array(3), ambiance: Float64Array.from([1, 1, 1]),
    jour: 1, lampes: 1, etoiles: 1,
    solid: new Float32Array(V.solid), glass: new Float32Array(V.glass), points: new Float32Array(V.points),
    sale: { solid: false, glass: false, points: false, pools: false }, appels: 0,
    regimes: { solid: Uint8Array.from(V.regimes.solid), glass: Uint8Array.from(V.regimes.glass), points: Uint8Array.from(V.regimes.points) },
  };
  const base32 = { solid: new Float32Array(C.solid), glass: new Float32Array(C.glass), points: new Float32Array(C.points) };
  const dernier = new Float64Array(24).fill(NaN), zn = new Float64Array(3), hz = new Float64Array(3);
  const sig = new Float64Array(24);
  const fini = v => typeof v === "number" && Number.isFinite(v);
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const trois = (src, out, repli) => { for (let i = 0; i < 3; i++) out[i] = src && fini(src[i]) ? Math.max(0, src[i]) : repli[i]; };

  /** Takes a state; false when it is the one already applied. */
  C.ciel = function ciel(etat) {
    if (!etat || typeof etat !== "object") return false;
    const po = etat.poids, p0 = po && fini(po[0]) ? po[0] : 1, p1 = po && fini(po[1]) ? po[1] : 0, p2 = po && fini(po[2]) ? po[2] : 0;
    const sol = etat.soleil || {}, dir = sol.dir, inten = fini(sol.intensite) ? Math.max(0, sol.intensite) : 0;
    const lampes = fini(etat.lampes) ? clamp01(etat.lampes) : clamp01(p2), etoiles = fini(etat.etoiles) ? clamp01(etat.etoiles) : 0;
    trois(etat.zenith, zn, [0.1, 0.14, 0.3]); trois(etat.horizon, hz, [0.2, 0.22, 0.35]);
    let k = 0;
    sig[k++] = p0; sig[k++] = p1; sig[k++] = p2; sig[k++] = inten; sig[k++] = lampes; sig[k++] = etoiles;
    for (let i = 0; i < 3; i++) sig[k++] = dir && fini(dir[i]) ? dir[i] : 0;
    for (let i = 0; i < 3; i++) sig[k++] = zn[i];
    for (let i = 0; i < 3; i++) sig[k++] = hz[i];
    let pareil = true;
    for (let i = 0; i < k; i++) if (Math.abs(sig[i] - dernier[i]) > 1e-4 || dernier[i] !== dernier[i]) { pareil = false; break; }
    if (pareil) return false;
    for (let i = 0; i < k; i++) dernier[i] = sig[i];
    C.appels++;
    // the weights of the hour
    const jour = clamp01(p0 + HEURE.JOUR_BLEU * p1 + HEURE.JOUR_LAMPES * p2);
    C.jour = jour; C.lampes = lampes; C.etoiles = etoiles;
    // the background and the fog: the dark museum keeps (1 - FOND) of its own colour
    for (let i = 0; i < 3; i++) {
      C.fond[i] = lerp(fond0[i], (zn[i] + hz[i]) / 2, HEURE.FOND);
      C.brume[i] = lerp(brume0[i], hz[i], HEURE.FOND);
    }
    // the main light: its direction, and its colour from its height (orange near the horizon, white-warm high), weighed by the intensity
    let dx = fini(dir && dir[0]) ? dir[0] : 0, dy = fini(dir && dir[1]) ? dir[1] : 1, dz = fini(dir && dir[2]) ? dir[2] : 0;
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    C.soleil[0] = dx; C.soleil[1] = dy; C.soleil[2] = dz;
    const haut = clamp01(dy / 0.5), reste = dy > 0 ? inten * HEURE.SOLEIL : 0;
    C.soleilCol[0] = reste * lerp(1.0, 1.0, haut); C.soleilCol[1] = reste * lerp(0.46, 0.93, haut); C.soleilCol[2] = reste * lerp(0.2, 0.82, haut);
    // the walls' own light: brighter by day, tinted by the horizon
    const hmax = Math.max(hz[0], hz[1], hz[2], 1e-3);
    for (let i = 0; i < 3; i++) C.ambiance[i] = 1 + 0.4 * jour * (0.6 + 0.8 * hz[i] / hmax);
    // the layers: the lamps and the stars by the evening, the panes by the sky
    const gl = 0.18 + 0.82 * lampes;
    for (const couche of COUCHES) {
      const out = C[couche], src = base32[couche], regs = C.regimes[couche], pas = couche === "points" ? 8 : 10;
      for (let v = 0, n = regs.length; v < n; v++) {
        const r = regs[v];
        if (r === REGIME.FIXE) continue;
        const o = v * pas;
        if (couche === "points") {
          out[o + 6] = src[o + 6] * (r === REGIME.ETOILE ? etoiles : lampes);
        } else if (r === REGIME.SOIR) {
          out[o + 6] = src[o + 6] * gl; out[o + 7] = src[o + 7] * gl; out[o + 8] = src[o + 8] * gl; out[o + 9] = src[o + 9] * lampes;
        } else if (r === REGIME.FENETRE) {
          out[o + 6] = hz[0]; out[o + 7] = hz[1]; out[o + 8] = hz[2];
        } else if (r === REGIME.VERRIERE) {
          out[o + 6] = zn[0]; out[o + 7] = zn[1]; out[o + 8] = zn[2];
        } else if (r === REGIME.CIEL) {
          out[o + 6] = zn[0] * 0.55; out[o + 7] = zn[1] * 0.55; out[o + 8] = zn[2] * 0.55;
        }
      }
      C.sale[couche] = true;
    }
    C.sale.pools = true;
    return true;
  };
  /**
   * The model-maker's lamp on its arm (D170 (d) 261): the arm and the head turn about the pole, from the east side of the table at 14 h to the west side at 18 h 34; a
   * `heure` that is not a number (the sky of the visit) puts the lamp back in the middle, where it was drawn. Rewrites in place, allocates nothing; false when the
   * plan has no such lamp or it is already there.
   */
  C.lampe = function lampe(i, heure) {
    const B = V.bras;
    if (!B) return false;
    const h = fini(heure) ? Math.min(18.6, Math.max(14, heure)) : 16.3, t = (h - 16.3) / 2.3;        // -1 at 14 h, +1 at 18 h 34
    const ang = fini(heure) ? -t * (35 * Math.PI / 180) : 0;
    if (C.angleBras === ang) return false;
    C.angleBras = ang;
    const co = Math.cos(ang), si = Math.sin(ang);
    for (const [couche, pas, pn] of [["solid", 10, true], ["points", 8, false]]) {
      const [a, b] = B[couche], out = C[couche], src = base32[couche];
      for (let v = a; v < b; v++) {
        const o = v * pas, dx = src[o] - B.px, dz = src[o + 2] - B.pz;
        out[o] = B.px + dx * co - dz * si; out[o + 2] = B.pz + dx * si + dz * co;
        if (pn) { const nx = src[o + 3], nz = src[o + 5]; out[o + 3] = nx * co - nz * si; out[o + 5] = nx * si + nz * co; }
      }
      C.sale[couche] = true;
    }
    return true;
  };
  C.angleBras = 0;
  return C;
}
