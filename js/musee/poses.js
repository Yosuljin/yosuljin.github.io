// Where a work puts its small things, worked out from the plan and shared by the drawing (rendu-plan.js) and the sound (acoustique.js),
// so that the trays that are seen and the trays that are heard stand in one place. Pure: no DOM, no GL, no import.
// Today's plan gives, number for number, what rendu.js and the table of the sound used to write by hand.

const r6 = v => Math.round(v * 1e6) / 1e6;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * The three trays of a darkroom's work (type "cuves"): along the wall of its room that the work is nearest to, half a metre off that wall's
 * face, 1.3 m apart, the middle one level with the work. Returns [{ x, z, axe }] (axe "z": the row runs along z, against a wall of x).
 */
export function bacsDe(o, s) {
  const e = s.mur / 2 + 0.5, d = [o.x - s.x0, s.x1 - o.x, o.z - s.z0, s.z1 - o.z], k = d.indexOf(Math.min(...d));
  const long = k < 2 ? [s.z0 + 0.5, s.z1 - 0.5] : [s.x0 + 0.5, s.x1 - 0.5], c = k < 2 ? o.z : o.x, fixe = [s.x0 + e, s.x1 - e, s.z0 + e, s.z1 - e][k];
  return [-1.3, 0, 1.3].map(dv => { const u = r6(borne(c + dv, long[0], long[1])); return k < 2 ? { x: r6(fixe), z: u, axe: "z" } : { x: u, z: r6(fixe), axe: "x" }; });
}

/**
 * The frame of a PC (type "pc", with `assise` and `ecran`): f is the unit direction from the chair to the screen, d the unit direction to the
 * visitor's right when facing it. The two speakers stand 13 cm past the screen, 0.8 m to each side of it.
 */
export function reperePc(o) {
  const fx = o.ecran.x - o.assise.x, fz = o.ecran.z - o.assise.z, l = Math.hypot(fx, fz) || 1, ax = fx / l, az = fz / l;
  const haut = [-0.8, 0.8].map(c => ({ x: r6(o.ecran.x + ax * 0.13 - az * c), z: r6(o.ecran.z + az * 0.13 + ax * c) }));
  return { f: [ax, az], d: [-az, ax], haut };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The visitor's gestures, worked out from the plan (D170 (d) 230 to 234): what a button may offer, where one sits and gets up, which way
// a lectern and a book face. Pure like the rest of this file: the walls, the furniture and the rooms are handed in, nothing is imported.
// Rectangles are [x0, z0, x1, z1]; a yaw of 0 looks north (z grows to the south), -π/2 looks east, π/2 west, π south.
// ---------------------------------------------------------------------------------------------------------------------------------

const EPS = 1e-6;
export const RAYON_CORPS = 0.32;                       // the visitor's body (marche.js)
export const PORTEE_SIEGE = 1.6;                       // how near a seat must be for the button « S’ASSEOIR »
export const OEIL_ASSIS = 1.16;                        // the eye of someone sitting (the PC's chair says it too)
export const OEIL_DEBOUT = 1.62;                       // marche.js's eye
export const VITESSE_CAP = Math.PI / 4;                // a slide turns at 45° a second at most, at its peak and not on average (PLAN.md « Les gestes qui glissent »)
const PENTE_MAX = 1.5;                                 // the cubic ease (3u² − 2u³) turns 1.5 times faster than the average at its middle: the duration is made for that peak
export const PORTEE_DEFAUT = { carte: 3.4, panneau: 3.2, cadre: 2.2 };
const yawDe = (fx, fz) => Math.atan2(-fx || 0, -fz || 0) || 0;     // the yaw that looks along (fx, fz); π, never -π, to the south
const dansRect = (r, x, z) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
const angleDe = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The distance along a ray from (x, z) in the unit direction (dx, dz) to the first rectangle's inside, or `max`. A rectangle that holds the origin is not hit. */
export function rayonVers(x, z, dx, dz, rects, max = Infinity) {
  let t = max;
  for (const r of rects) {
    if (dansRect(r, x, z)) continue;
    let t0 = 0, t1 = t, ok = true;
    for (const [p, q, lo, hi] of [[x, dx, r[0] + EPS, r[2] - EPS], [z, dz, r[1] + EPS, r[3] - EPS]]) {
      if (Math.abs(q) < 1e-12) { if (p < lo || p > hi) { ok = false; break; } continue; }
      let a = (lo - p) / q, b = (hi - p) / q;
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < t) t = t0;
  }
  return t;
}

/** Is the straight line from (ax, az) to (bx, bz) free of the rectangles' inside? A rectangle that holds the far end does not count (the line stops short of it). */
export function ligneLibre(ax, az, bx, bz, rects) {
  const l = Math.hypot(bx - ax, bz - az);
  if (l < EPS) return true;
  const dx = (bx - ax) / l, dz = (bz - az) / l;
  return !(rayonVers(ax, az, dx, dz, rects.filter(r => !dansRect(r, bx, bz)), l) < l - 1e-9);
}

/** The rectangles of the decor that blocks and is tall enough to hide what stands behind it (a tree, a screen), from the plan's decor. */
export function rectsPleins(decor, hauteur = 1.8) {
  const out = [];
  for (const d of decor || []) if (d.bloque && !d.suspendue && (d.h ?? 1) >= hauteur) { const w = d.w ?? 1, p = d.d ?? 1; out.push([d.x - w / 2, d.z - p / 2, d.x + w / 2, d.z + p / 2]); }
  return out;
}

/**
 * The point an exhibit is seen from the front at: a work hung on a wall (a panel, a frame: it has a normal) is taken at the face of the wall it
 * hangs on, whatever that wall's thickness and wherever the plan's cote puts it (inside the wall, as the 16:39 plan has it, or off it); another is
 * taken where it stands. `murs` are the rectangles of the walls and the cloisons.
 */
export function pointDeVue(o, murs) {
  if (!(o.nx || o.nz)) return [o.x, o.z];
  let t = 0;
  while (t < 1.2 && murs.some(r => dansRect(r, o.x + o.nx * t, o.z + o.nz * t))) t += 0.02;
  return [o.x + o.nx * (t + 0.03), o.z + o.nz * (t + 0.03)];
}

/**
 * The exhibits as targets of the button (musee.js): where the visitor is measured to (1.1 m in front of a panel or a frame), the range, and the
 * point the sight must reach (`vx`, `vz`).
 */
export function preparerCibles(oeuvres, murs) {
  return oeuvres.map(o => {
    const [vx, vz] = pointDeVue(o, murs);
    return { o, x: o.x + (o.nx || 0) * 1.1, z: o.z + (o.nz || 0) * 1.1, vx, vz, portee: o.portee || PORTEE_DEFAUT[o.type] || 2.4 };
  });
}

const SIEGE_MALUS = 0.8, SIEGE_PROCHE = 0.3;                                 // what a seat loses in the score against a work, and how near one must be to it to keep it (D170 (d) 239)
/**
 * What the button offers at (j.x, j.z, j.yaw): the target within range, in front (or within 1.2 m), that the visitor SEES — no wall, cloison or tall
 * piece of decor between the eye and the work (a work of the next room, behind a wall, is not offered) — with the best score; null when none.
 * `verbe(o)` says whether an exhibit can be used now.
 */
export function aPorteeDe(j, cibles, murs, verbe) {
  let best = null, bestS = -2;
  const fx = -Math.sin(j.yaw), fz = -Math.cos(j.yaw);
  for (const c of cibles) {
    // a seat is measured to its nearest edge (a bench two and a half metres long is reached from either end), a work to its middle
    const tx = c.rect ? Math.max(c.rect[0], Math.min(c.rect[2], j.x)) : c.x, tz = c.rect ? Math.max(c.rect[1], Math.min(c.rect[3], j.z)) : c.z;
    const dx = tx - j.x, dz = tz - j.z, d = Math.hypot(dx, dz);
    if (d > c.portee || !verbe(c.o)) continue;
    const face = (dx * fx + dz * fz) / (d || 1);
    if (face < 0.45 && d > 1.2) continue;
    const s = face - d * 0.15 - (c.rect && d > SIEGE_PROCHE ? SIEGE_MALUS : 0);       // a seat gives way to a work in the same line of sight, unless one stands at it (a stool a step from the lectern must not take its button)
    if (s <= bestS) continue;
    if (!ligneLibre(j.x, j.z, c.rect ? tx : c.vx ?? c.x, c.rect ? tz : c.vz ?? c.z, murs)) continue;
    bestS = s; best = c;
  }
  return best;
}

// ---------- Seats ----------

const SIEGE_PAR_TYPE = /^(banc|tabouret)/;
const vecteur = v => { const l = Array.isArray(v) ? Math.hypot(v[0], v[1]) : NaN; return l > 0.5 && l < 1.5 ? [v[0] / l, v[1] / l] : null; };
const axe = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dz) || 1]);

/**
 * Is this piece of decor a seat? A bench or a stool, unless the plan says `siege: false`; anything else that says `siege: true` (a chair that stands
 * free). A chair stacked or tucked under a table is not one.
 */
export const estSiege = d => d.siege === true || (d.siege !== false && SIEGE_PAR_TYPE.test(d.type));

/** A point read as { x, z }: a pair or an object. */
const point = v => (Array.isArray(v) && v.length >= 2 && v.every(Number.isFinite) ? { x: v[0], z: v[1] } : v && Number.isFinite(v.x) && Number.isFinite(v.z) ? { x: v.x, z: v.z } : null);

/**
 * Where one stands up from a seat: the first free spot, in the order of the gesture — in front of a seat that faces the room (0.35 m clear of its
 * edge), behind a seat that faces a screen —, then further, then along the seat, then all round. A spot is free when the body (radius `rayon`)
 * touches no wall, no furniture, no round plinth, when it is in the seat's room and the straight line from the seat to it crosses no wall.
 * `siege`: { x, z, f (the unit axis it faces), demi (half its depth along f), demiLong, derriere, premiers (spots to try before the rest) }.
 * `monde`: { murs (walls and cloisons), bloquants, cercles ([x, z, r]), salleDe(x, z) }.
 */
export function pointDebout(siege, monde, rayon = RAYON_CORPS) {
  const { x, z, f, demi, demiLong, derriere, premiers = [] } = siege;
  const salle = monde.salleDe(x, z);
  const proche = (r, px, pz) => dansRect(r, px, pz) || Math.hypot(Math.max(r[0] - px, 0, px - r[2]), Math.max(r[1] - pz, 0, pz - r[3])) < rayon - 1e-9;
  const libre = (px, pz) => {
    if (!salle || monde.salleDe(px, pz)?.id !== salle.id) return false;
    if (monde.murs.some(r => proche(r, px, pz)) || monde.bloquants.some(r => !dansRect(r, x, z) && proche(r, px, pz))) return false;
    if ((monde.cercles || []).some(c => Math.hypot(px - c[0], pz - c[1]) < c[2] + rayon)) return false;
    return ligneLibre(x, z, px, pz, monde.murs);
  };
  const essais = [...premiers], sens = derriere ? -1 : 1;
  for (let k = 0; k < 8; k++) { const e = demi + 0.35 + rayon + 0.15 * k; essais.push([x + f[0] * e * sens, z + f[1] * e * sens]); }
  for (let k = 0; k < 4; k++) { const e = demi + 0.35 + rayon + 0.15 * k; essais.push([x - f[0] * e * sens, z - f[1] * e * sens]); }
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) { const e = demiLong + 0.35 + rayon + 0.15 * k; essais.push([x - f[1] * e * s, z + f[0] * e * s]); }
  for (let r = 0.8; r <= 2.4; r += 0.2) for (let a = 0; a < 24; a++) essais.push([x + Math.cos(a * Math.PI / 12) * r, z + Math.sin(a * Math.PI / 12) * r]);
  for (const [px, pz] of essais) if (libre(px, pz)) return { x: px, z: pz };
  return null;
}

/**
 * The seats of a plan, each with the pose of the eye and the place where one stands up. `monde`: { decor, oeuvres, murs, bloquants, cercles,
 * salleDe(x, z), assises (the plan's own poses, if it has them) }.
 *   - a bench or a stool of the decor (`estSiege`) and the chair of a PC (type "pc", with `assise` and `ecran`);
 *   - the pose is the plan's when it says one — on the seat (`assise: { x, y, z, yaw }`, `debout`) or in the plan's `assises`
 *     ({ x, z (the eye), cap | yaw, y, pitch | regard_degres, oeil, debout, approche_m | portee }, matched by place) —, else worked out from the seat's face: a seat with its back to a wall faces away from it;
 *     a free one faces a work in front of it or the way it sees farthest; a work within 30° of the axis is looked at squarely; the eye is 1.16 m high.
 * Returns [{ id, type, nom, salle, x, z, y, yaw, debout: { x, z, yaw }, portee, o (the PC exhibit, if it is one), declaree }].
 */
export function siegesDuPlan(monde) {
  const out = [];
  // what a seat may face: the works that stand in the room (a wall work is looked at from the room, not sat before), the tall decor
  const oeuvresVisees = monde.oeuvres.filter(o => o.type !== "livre" && !(o.nx || o.nz)).map(o => ({ x: o.x, z: o.z }));
  const cibles = [...oeuvresVisees, ...(monde.decor || []).filter(d => !estSiege(d) && (d.h ?? 0) >= 1.2 && d.type !== "lampe" && d.type !== "galerie-haute").map(d => ({ x: d.x, z: d.z }))];
  const lu = (liste, x, z) => (liste || []).find(a => Math.hypot((a.x ?? 0) - x, (a.z ?? 0) - z) < 0.3);
  const tout = [...monde.murs, ...monde.bloquants];
  const nommer = d => (d.type === "tabouret" ? "Un tabouret" : d.type === "banc" ? "Un banc" : "Une chaise");

  (monde.decor || []).forEach((d, i) => {
    if (!estSiege(d)) return;
    const w = d.w ?? 1, p = d.d ?? 1, salle = monde.salleDe(d.x, d.z);
    if (!salle) return;
    const dite = lu(monde.assises, d.x, d.z) || null, demande = d.assise || dite;
    const base = { id: `siege-${d.type}-${i}`, type: d.type, nom: nommer(d), salle: salle.id, portee: demande?.approche_m ?? demande?.portee ?? d.portee ?? PORTEE_SIEGE, rect: [d.x - w / 2, d.z - p / 2, d.x + w / 2, d.z + p / 2] };
    const fronts = w >= p * 1.5 ? [[0, -1], [0, 1]] : p >= w * 1.5 ? [[1, 0], [-1, 0]] : [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const demiSur = f => Math.abs(f[0]) * w / 2 + Math.abs(f[1]) * p / 2;
    const autres = tout.filter(r => !dansRect(r, d.x, d.z));
    let f, yaw;
    const cap = demande && (Number.isFinite(demande.yaw) ? demande.yaw : Number.isFinite(demande.cap) ? demande.cap : NaN);
    if (Number.isFinite(cap)) { yaw = cap; f = [-Math.sin(cap), -Math.cos(cap)]; }
    else {
      let meilleur = null;
      for (const c of fronts) {
        const demi = demiSur(c), dos = rayonVers(d.x - c[0] * demi, d.z - c[1] * demi, -c[0], -c[1], autres, 0.4);
        const devant = rayonVers(d.x + c[0] * demi, d.z + c[1] * demi, c[0], c[1], autres, 12);
        let vise = 0;
        for (const t of cibles) {
          const dx = t.x - d.x, dz = t.z - d.z, l = Math.hypot(dx, dz);
          if (l < 0.3 || l > 8 || (dx * c[0] + dz * c[1]) / l < 0.5 || !ligneLibre(d.x, d.z, t.x, t.z, autres)) continue;
          vise = Math.max(vise, 30 - 3 * l);
        }
        const score = (dos < 0.3 ? 100 : 0) + (vise || Math.min(devant, 3));
        if (!meilleur || score > meilleur.score + 1e-9) meilleur = { c, score };
      }
      f = meilleur.c; yaw = yawDe(f[0], f[1]);
      let cible = null, dmin = Infinity;
      for (const t of oeuvresVisees) {
        const dx = t.x - d.x, dz = t.z - d.z, l = Math.hypot(dx, dz);
        if (l > 0.3 && l <= 6 && (dx * f[0] + dz * f[1]) / l > 0.85 && l < dmin && ligneLibre(d.x, d.z, t.x, t.z, autres)) { dmin = l; cible = [dx / l, dz / l]; }
      }
      if (cible) { f = cible; yaw = yawDe(f[0], f[1]); }
    }
    const a = axe(f[0], f[1]), demi = demiSur(a), demiLong = Math.abs(a[0]) >= Math.abs(a[1]) ? p / 2 : w / 2;
    const oeil = point(demande?.oeil) || (d.assise && point(d.assise)) || (dite && point(dite)) || { x: d.x, z: d.z };
    // the head: level, a little down, unless the plan lifts it (`pitch` in radians, or `regard_degres`: a seat that looks up at the sky)
    const pitch = Number.isFinite(demande?.pitch) ? demande.pitch : Number.isFinite(demande?.regard_degres) ? Math.min(1.25, Math.max(-1.25, demande.regard_degres * Math.PI / 180)) : -0.06;
    const dit = point(demande?.debout) || point(d.debout);
    const debout = dit || pointDebout({ x: d.x, z: d.z, f: a, demi, demiLong }, monde) || { x: d.x + 1.2, z: d.z };
    const dossier = Number.isFinite(demande?.pente_dossier_deg) ? demande.pente_dossier_deg : Number.isFinite(d.y_dossier_deg) ? d.y_dossier_deg : null;     // the back of the bench under the sky disc: 35 degrees (D170 (d) 270)
    out.push({ ...base, ...(dossier !== null ? { dossier: dossier * Math.PI / 180 } : {}), x: oeil.x, z: oeil.z, y: Number.isFinite(demande?.y) ? demande.y : OEIL_ASSIS, yaw, pitch, debout: { x: debout.x, z: debout.z, yaw }, declaree: Number.isFinite(cap) || !!dit });
  });

  // the chair of a PC: the plan gives the eye and the screen; one stands up behind the chair, away from the desk
  for (const o of monde.oeuvres) {
    if (o.type !== "pc" || !o.assise || !o.ecran) continue;
    const { f } = reperePc(o), a = o.assise, dite = lu(monde.assises, a.x, a.z), dit = point(o.debout) || point(a.debout) || point(dite?.debout);
    const debout = dit || pointDebout({ x: a.x, z: a.z, f: axe(f[0], f[1]), demi: 0.25, demiLong: 0.25, derriere: true, premiers: [[o.x - f[0] * 0.95, o.z - f[1] * 0.95]] }, monde) || { x: a.x - f[0] * 0.95, z: a.z - f[1] * 0.95 };
    out.push({ id: o.id, type: "pc", nom: o.nom, salle: o.salle, x: a.x, z: a.z, y: a.y ?? OEIL_ASSIS, yaw: a.yaw, debout: { x: debout.x, z: debout.z, yaw: a.yaw }, portee: dite?.approche_m ?? o.portee ?? 1.7, o, declaree: !!dit });
  }
  return out;
}

/** The poses of the gesture of sitting at a PC: the eye goes to the chair, then into the screen, 0.5 m before it along the line from the chair to it. */
export function posesAssisPc(de, siege) {
  const { f } = reperePc(siege.o), e = siege.o.ecran;
  const chaise = { x: siege.x, y: siege.y, z: siege.z, yaw: siege.yaw, pitch: -0.06 };
  const dit = point(e.dans);                                              // the plan's own « into the screen » (ecran.dans), else 0.5 m before it
  const dedans = { x: dit ? dit.x : e.x - f[0] * 0.5, y: Number.isFinite(e.dans?.y) ? e.dans.y : e.y, z: dit ? dit.z : e.z - f[1] * 0.5, yaw: siege.yaw, pitch: 0 };
  return { chaise, dedans, poses: [de, chaise, dedans] };
}

/** How long each slide between poses lasts (ms): the turn at 45° a second at most at its peak (a quarter turn takes 3 s), the way at 2 m/s at most, the whole gesture at least `minimum` ms. */
export function dureesGeste(poses, { minimum = 900, vitesse = 2 } = {}) {
  const d = [];
  for (let i = 0; i + 1 < poses.length; i++) {
    const a = poses[i], b = poses[i + 1];
    d.push(Math.max(Math.abs(angleDe(b.yaw - a.yaw)) * PENTE_MAX / VITESSE_CAP, Math.hypot(b.x - a.x, b.z - a.z, (b.y - a.y) || 0) / vitesse, 0.001) * 1000);
  }
  const somme = d.reduce((s, v) => s + v, 0);
  return somme >= minimum ? d : d.map(v => v * minimum / somme);
}

/** The pose `t` ms into a gesture (its poses and the durations of dureesGeste); the last one when it is over. */
export function poseAu(poses, durees, t) {
  let reste = Math.max(0, t), i = 0;
  while (i < durees.length - 1 && reste >= durees[i]) { reste -= durees[i]; i++; }
  const u = Math.min(1, reste / durees[i]), f = u * u * (3 - 2 * u), a = poses[i], b = poses[i + 1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, yaw: a.yaw + angleDe(b.yaw - a.yaw) * f, pitch: a.pitch + (b.pitch - a.pitch) * f };
}

// ---------- Which way a lectern and a book face ----------

/**
 * The side a reader stands on, as a unit axis [ex, ez] (from the lectern toward the reader). The plan's `lecteur` when it says one; else toward the
 * nearest seat (a stool) within 2.5 m in the same room; else toward the way into the room (its arrival); else east (the museum of today's).
 * `monde`: { decor, arrivees, salleDe(x, z) }.
 */
export function orientationPupitre(o, monde) {
  const dit = vecteur(o.lecteur);
  if (dit) return axe(dit[0], dit[1]);
  const salle = monde.salleDe(o.x, o.z);
  let meilleur = null, dmin = 2.5;
  for (const d of monde.decor || []) {
    if (!estSiege(d) || monde.salleDe(d.x, d.z)?.id !== salle?.id) continue;
    const l = Math.hypot(d.x - o.x, d.z - o.z);
    if (l < dmin && l > 0.1) { dmin = l; meilleur = [d.x - o.x, d.z - o.z]; }
  }
  if (meilleur) return axe(meilleur[0], meilleur[1]);
  const a = salle && monde.arrivees && monde.arrivees[salle.id];
  if (a && Math.hypot(a.x - o.x, a.z - o.z) > 0.5) return axe(a.x - o.x, a.z - o.z);
  return [1, 0];
}

/**
 * The way the spine of the book on its shelf faces, as a unit axis [dx, dz]: the plan's `dos` when it says one; else away from the back of the
 * shelf that holds it (the side of the shelf nearest to its room's wall); else away from the nearest wall of the room; else east.
 * `monde`: { meubles ({ nom: rect }), salleDe(x, z) }.
 */
export function orientationLivre(o, monde) {
  const dit = vecteur(o.dos);
  if (dit) return axe(dit[0], dit[1]);
  const salle = monde.salleDe(o.x, o.z);
  const rayon = Object.entries(monde.meubles || {}).find(([nom, r]) => /^rayons/.test(nom) && o.x >= r[0] - 0.3 && o.x <= r[2] + 0.3 && o.z >= r[1] - 0.3 && o.z <= r[3] + 0.3);
  if (!salle) return [1, 0];
  const r = rayon ? rayon[1] : [o.x, o.z, o.x, o.z];
  const d = [r[0] - salle.x0, salle.x1 - r[2], r[1] - salle.z0, salle.z1 - r[3]], k = d.indexOf(Math.min(...d));
  return [[1, 0], [-1, 0], [0, 1], [0, -1]][k];
}

/**
 * A point at `u` along the unit axis `e` and `v` across it (to its left, (-ez, ex)) from (x, z): how the lectern and the book are laid out in their
 * own frame, for any side. For e = (1, 0) it is x + u, z + v, term for term.
 */
export const enRepere = (x, z, e, u, v) => [x + e[0] * u + (-e[1]) * v, z + e[1] * u + e[0] * v];

// ---------- Where one starts, and the gestures of the model (etape 4, lot B: D170 (d) 266 and 270) ----------

/** Where the visitor stands at the first load, with no link: the plan's `depart` ({ lieu: "entree" } the entrance; a room's id its arrival); else the entrance. */
export function lieuDeDepart(depart, entree, arrivees) {
  const lieu = depart && depart.lieu;
  if (lieu && lieu !== "entree" && arrivees && arrivees[lieu]) return arrivees[lieu];
  return entree;
}

/** The hours the lamp of the model can be put at, along its arm (hours; null gives the sky back to the visit). */
export const HEURES_DE_LA_LAMPE = [14, 15.5, 17 + 10 / 60, 18 + 34 / 60, null];
/** The position that follows `i` (0 when the lamp is at its first, after the visit's own sky). */
export const lampeSuivante = i => (i + 1) % HEURES_DE_LA_LAMPE.length;

/**
 * The gestures of the model (plan.maquette.gestes) as targets for aPorteeDe: the lamp, at (x, z), reached from `acces` within `portee_m`; the sight is taken from
 * the access point (the lamp itself is a solid piece of decor). -> [{ o: { id, type: "geste", nom, salle, verbe, geste }, x, z, vx, vz, portee }]
 */
export function ciblesDesGestes(maquette, salleDe) {
  const l = maquette && maquette.gestes && maquette.gestes.lampe;
  if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.z)) return [];
  const acces = l.acces && Number.isFinite(l.acces.x) ? l.acces : { x: l.x, z: l.z }, salle = salleDe(l.x, l.z);
  return [{ o: { id: "lampe-maquette", type: "geste", geste: "lampe", nom: "La lampe du maquettiste", salle: salle ? salle.id : "", verbe: "DÉPLACER LA LAMPE" },
    x: l.x, z: l.z, vx: acces.x, vz: acces.z, portee: Number.isFinite(l.portee_m) ? l.portee_m : 1.6 }];
}
