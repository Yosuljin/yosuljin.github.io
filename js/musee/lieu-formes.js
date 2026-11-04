// The shapes of the place (tiers 1 and 2): the vertex format and the solids every module of the place writes in. Pure: no DOM, no GL.
// A vertex is twelve floats, `x y z | nx ny nz | r g b | roughness | e | kind`, triangles not indexed, counter-clockwise seen from the
// normal; the normal is the triangle's. Extracted unchanged from rendu-lieu.js (D170 (d) 200) so that the modules that build the walls
// (lieu-salles.js) and the objects (lieu-objets.js) write the same vertices as the drawing; rendu-lieu.js imports it.
const TAU = Math.PI * 2;

// ---------- Matter ----------
// A material: c (albedo, linear; for a light, its colour), r (roughness), e (baked light, or a light's strength), k (kind).
export const KIND = Object.freeze({ LAQUE: 0, PLATRE: 1, PLAFOND: 2, BOIS: 3, TISSU: 4, METAL: 5, LUMIERE: 6, PAPIER: 7, LIQUIDE: 8, BETON: 9, BRIQUE: 10, PIERRE: 11, FAIENCE: 12, ECORCE: 13, TERRE: 14 });
export const M = (c, r, k, e = 0) => ({ c, r, k, e });
export const lumiere = (c, e) => M(c, 1, 6, e);
/** The named matters (linear albedo): what a plan's roles ask for (site-lieu-recherches/materiaux). */
export const MATIERES = Object.freeze({
  PIERRE: M([0.1, 0.095, 0.09], 0.7, KIND.PIERRE), CHENE: M([0.11, 0.07, 0.042], 0.5, KIND.BOIS), NOYER: M([0.05, 0.029, 0.019], 0.55, KIND.BOIS),
  LAITON: M([0.6, 0.43, 0.2], 0.34, KIND.METAL), FONTE: M([0.05, 0.05, 0.055], 0.5, KIND.METAL), ACIER: M([0.42, 0.42, 0.44], 0.32, KIND.METAL),
  ACIER_NOIR: M([0.03, 0.03, 0.034], 0.4, KIND.METAL), TISSU: M([0.022, 0.02, 0.026], 1, KIND.TISSU), PAPIER: M([0.6, 0.58, 0.55], 0.85, KIND.PAPIER),
  LIQUIDE: M([0.006, 0.006, 0.007], 0.04, KIND.LIQUIDE), ECORCE: M([0.045, 0.036, 0.03], 0.95, KIND.ECORCE), MOUSSE: M([0.02, 0.04, 0.015], 0.95, KIND.TERRE),
  LAQUE: M([0.012, 0.011, 0.014], 0.26, KIND.LAQUE), NOIR: M([0.016, 0.015, 0.018], 0.42, KIND.LAQUE), NOIR_MAT: M([0.02, 0.019, 0.022], 0.75, KIND.LAQUE),
});

// ---------- Geometry: 12 floats a vertex ----------
/** True when the triangle a, b, c turns counter-clockwise seen from where n points (its front face). */
export const face = (a, b, c, n) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
};
// Every quad and disc is turned so its front faces where its normal points: the drawing culls back faces.
export function Q(out, a, b, c, d, n, m) {
  if (!face(a, b, c, n)) { const t = b; b = d; d = t; }
  for (const p of [a, b, c, a, c, d]) out.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
}
/** A quad whose light runs from `e0` at its a-b edge to `e1` at its d-c edge (a picture light on a panel). */
export function Qg(out, a, b, c, d, n, m, e0, e1) {
  const v = face(a, b, c, n) ? [[a, e0], [b, e0], [c, e1], [a, e0], [c, e1], [d, e1]] : [[a, e0], [d, e1], [c, e1], [a, e0], [c, e1], [b, e0]];
  for (const [p, e] of v) out.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r, e, m.k);
}
/** An axis-aligned box; `sans` lists the faces left out ("bas", "haut", "x0", "x1", "z0", "z1"). */
export function B(out, x0, y0, z0, x1, y1, z1, m, sans = "bas") {
  if (!sans.includes("haut")) Q(out, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], m);
  if (!sans.includes("bas")) Q(out, [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0], m);
  if (!sans.includes("z1")) Q(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], m);
  if (!sans.includes("z0")) Q(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], m);
  if (!sans.includes("x1")) Q(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], m);
  if (!sans.includes("x0")) Q(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], m);
}
/** A box by its centre and three half-axes (what turns). */
export function O(out, c, ax, ay, az, m) {
  const P = (i, j, k) => [c[0] + ax[0] * i + ay[0] * j + az[0] * k, c[1] + ax[1] * i + ay[1] * j + az[1] * k, c[2] + ax[2] * i + ay[2] * j + az[2] * k];
  const N = (v, s) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l * s, v[1] / l * s, v[2] / l * s]; };
  Q(out, P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), N(ay, 1), m);
  Q(out, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), N(ay, -1), m);
  Q(out, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), N(az, 1), m);
  Q(out, P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), N(az, -1), m);
  Q(out, P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), N(ax, 1), m);
  Q(out, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), N(ax, -1), m);
}
/** A cylinder standing on the floor's axis; `dedans`: its faces turned in (a shaft); `chapeau`: its top disc. */
export function CYL(out, cx, cz, r, y0, y1, m, seg = 40, dedans = false, chapeau = true) {
  for (let i = 0; i < seg; i++) {
    const a = i / seg * TAU, b = (i + 1) / seg * TAU, mm = (a + b) / 2, s = dedans ? -1 : 1;
    const pa = [cx + Math.cos(a) * r, cz + Math.sin(a) * r], pb = [cx + Math.cos(b) * r, cz + Math.sin(b) * r];
    if (dedans) Q(out, [pb[0], y0, pb[1]], [pa[0], y0, pa[1]], [pa[0], y1, pa[1]], [pb[0], y1, pb[1]], [-Math.cos(mm), 0, -Math.sin(mm)], m);
    else Q(out, [pa[0], y0, pa[1]], [pb[0], y0, pb[1]], [pb[0], y1, pb[1]], [pa[0], y1, pa[1]], [Math.cos(mm) * s, 0, Math.sin(mm) * s], m);
    if (chapeau) for (const p of [[cx, y1, cz], [pb[0], y1, pb[1]], [pa[0], y1, pa[1]]]) out.push(p[0], p[1], p[2], 0, 1, 0, m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
  }
}
/** A flat disc facing `n` (a lens, a downlight), around c. */
export function DISQUE(out, c, n, r, m, seg = 20) {
  const ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
  const l = Math.hypot(...u); u = u.map(v => v / l);
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const P = t => [c[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, c[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, c[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r];
  const sens = face(c, P(TAU / seg), P(0), n);
  for (let i = 0; i < seg; i++) {
    const a = i / seg * TAU, b = (i + 1) / seg * TAU;
    for (const p of sens ? [c, P(b), P(a)] : [c, P(a), P(b)]) out.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
  }
}
export const ligne = (out, a, b, col, k) => out.push(a[0], a[1], a[2], col[0], col[1], col[2], k, b[0], b[1], b[2], col[0], col[1], col[2], k);
export function cercle(out, cx, y, cz, r, col, k, seg = 64) {
  for (let i = 0; i < seg; i++) {
    const a = i / seg * TAU, b = (i + 1) / seg * TAU;
    ligne(out, [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, y, cz + Math.sin(b) * r], col, k);
  }
}
export function cadreLignes(out, x0, z0, x1, z1, y0, y1, col, k) {
  ligne(out, [x0, y0, z0], [x0, y1, z0], col, k); ligne(out, [x1, y0, z1], [x1, y1, z1], col, k);
  ligne(out, [x0, y1, z0], [x1, y1, z1], col, k); ligne(out, [x0, y0, z0], [x1, y0, z1], col, k);
}

/** A tube from p0 (radius r0) to p1 (radius r1), `seg` sides, ends open (a trunk, a branch, a leg). */
export function TUBE(out, p0, p1, r0, r1, m, seg = 8) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(...d) || 1, a = d.map(v => v / l);
  const ref = Math.abs(a[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let u = [a[1] * ref[2] - a[2] * ref[1], a[2] * ref[0] - a[0] * ref[2], a[0] * ref[1] - a[1] * ref[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu);
  const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
  const at = (p, r, t) => [p[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, p[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, p[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r];
  for (let i = 0; i < seg; i++) {
    const s = i / seg * TAU, e = (i + 1) / seg * TAU, mm = (s + e) / 2;
    Q(out, at(p0, r0, s), at(p0, r0, e), at(p1, r1, e), at(p1, r1, s), [u[0] * Math.cos(mm) + w[0] * Math.sin(mm), u[1] * Math.cos(mm) + w[1] * Math.sin(mm), u[2] * Math.cos(mm) + w[2] * Math.sin(mm)], m);
  }
}
/** A prism over a polygon [[x, z], ...] (counter-clockwise seen from above), from y0 to y1: its sides and its top; `sans` as in B. */
export function PRISME(out, polygone, y0, y1, m, sans = "bas") {
  const n = polygone.length;
  for (let i = 0; i < n; i++) {
    const a = polygone[i], b = polygone[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    Q(out, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [dz / l, 0, -dx / l], m);
  }
  if (!sans.includes("haut")) for (let i = 1; i + 1 < n; i++) for (const p of [polygone[0], polygone[i], polygone[i + 1]]) out.push(p[0], y1, p[1], 0, 1, 0, m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
  if (!sans.includes("bas")) for (let i = 1; i + 1 < n; i++) for (const p of [polygone[0], polygone[i + 1], polygone[i]]) out.push(p[0], y0, p[1], 0, -1, 0, m.c[0], m.c[1], m.c[2], m.r, m.e, m.k);
}
