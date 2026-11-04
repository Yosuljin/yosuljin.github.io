// What stops a visitor, as a pure function (D170 (d) 291): a round body of radius `rayon` pushed out of rectangles (the walls with
// their own thickness, the cloisons, the furniture, the decor that blocks) and out of circles (the plinths, the map's table).
// marche.js plays it; Node plays it too. Units are metres, x to the east, z to the south. No DOM, no clock, no import.

const EPS = 1e-9;

/** Pushes the point of `p` ({ x, z }) out of one rectangle [x0, z0, x1, z1]: to `rayon` from it, along the way it came out. */
export function hors(p, r, rayon) {
  const cx = p.x < r[0] ? r[0] : p.x > r[2] ? r[2] : p.x, cz = p.z < r[1] ? r[1] : p.z > r[3] ? r[3] : p.z;
  const ex = p.x - cx, ez = p.z - cz, d = Math.hypot(ex, ez);
  if (d >= rayon) return false;
  if (d > EPS) { p.x = cx + ex / d * rayon; p.z = cz + ez / d * rayon; return true; }
  // the centre is inside the rectangle (a step too long, a teleport): out by the nearest face
  const g = p.x - r[0], dr = r[2] - p.x, h = p.z - r[1], b = r[3] - p.z, m = Math.min(g, dr, h, b);
  if (m === g) p.x = r[0] - rayon; else if (m === dr) p.x = r[2] + rayon; else if (m === h) p.z = r[1] - rayon; else p.z = r[3] + rayon;
  return true;
}

/**
 * Pushes the point out of every rectangle and every circle [cx, cz, r]; three passes, so that a corner or two walls settle.
 * `qui` (optional, reused): { genre: "rect" | "cercle" | "", i } is set to the first thing that pushed (the contact's obstacle, etape 4).
 */
export function repousser(p, rects, cercles, rayon, qui = null) {
  if (qui) { qui.genre = ""; qui.i = -1; }
  for (let passe = 0; passe < 3; passe++) {
    let bouge = false;
    for (let i = 0; i < rects.length; i++) if (hors(p, rects[i], rayon)) { bouge = true; if (qui && !qui.genre) { qui.genre = "rect"; qui.i = i; } }
    for (let i = 0; i < cercles.length; i++) {
      const c = cercles[i], ex = p.x - c[0], ez = p.z - c[1], d = Math.hypot(ex, ez), min = c[2] + rayon;
      if (d < min && d > EPS) { p.x = c[0] + ex / d * min; p.z = c[1] + ez / d * min; bouge = true; if (qui && !qui.genre) { qui.genre = "cercle"; qui.i = i; } }
    }
    if (!bouge) break;
  }
}

/**
 * Moves the point by (dx, dz), in steps short enough (`pas` metres at most) that a thin wall is never jumped, pushing it out of what
 * stops it after each step: it slides along a wall instead of stopping against it.
 */
export function deplacer(p, dx, dz, rects, cercles, rayon, pas = 0.1, bilan = null) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / pas));
  if (bilan) bilan.contact = false;
  for (let i = 0; i < n; i++) {
    p.x += dx / n; p.z += dz / n;
    if (!bilan) { repousser(p, rects, cercles, rayon); continue; }
    const ax = p.x, az = p.z;
    repousser(p, rects, cercles, rayon, QUI);
    const ex = p.x - ax, ez = p.z - az, l = Math.hypot(ex, ez);
    if (l > 1e-7) {                                            // pushed out: a contact, its normal pointing away from the obstacle
      bilan.contact = true; bilan.nx = ex / l; bilan.nz = ez / l;
      bilan.x = p.x - bilan.nx * rayon; bilan.z = p.z - bilan.nz * rayon;      // the point of the surface that was touched
      bilan.genre = QUI.genre; bilan.i = QUI.i;
    }
  }
}
const QUI = { genre: "", i: -1 };

// ---------- What was touched, and how it sounds (etape 4, lot B: marche.surContact) ----------
// The contract with the sound (chocs.js, lot C): ev = { type: "mur" | "cloison" | "meuble" | "porte" | "vitre" | "grille", materiau, vitesse (m/s, the normal
// part of the walk into the obstacle), glisse (m/s, the part along it), x, z (the point touched), nx, nz (the normal, away from the obstacle), salle (the
// room's id), genre }. ONE "impact" at the start of a contact (normal speed 0.3 m/s or more), then a "frottement" at most every 80 ms while the visitor
// slides at 0.2 m/s or more (its `vitesse` is 0, so that `vitesse >= 0.3` alone says an impact). Pure: the caller passes the time.
export const SEUIL_IMPACT = 0.3, SEUIL_GLISSE = 0.2, PAUSE_FROTTEMENT = 0.08, FIN_DE_CONTACT = 0.15;

/**
 * The tracker of contacts: feed it the bilan of each step of `deplacer` (and the velocity the visitor was moving with), it calls `emettre(ev)`.
 * `qualifier(x, z, nx, nz, p)` -> { type, materiau, salle } says what was touched (creerQualificateur).
 */
export function creerContacts(qualifier, emettre) {
  let dedans = false, dernier = -1e9, dernierFrottement = -1e9;
  return {
    /** bilan: what deplacer filled; (vx, vz): the velocity into the step; p: the body; t: seconds. */
    pas(bilan, vx, vz, p, t) {
      if (!bilan.contact) { if (t - dernier > FIN_DE_CONTACT) dedans = false; return; }
      const nx = bilan.nx, nz = bilan.nz, dot = vx * nx + vz * nz;
      const vitesse = Math.max(0, -dot), glisse = Math.hypot(vx - dot * nx, vz - dot * nz);
      const debut = !dedans || t - dernier > FIN_DE_CONTACT;
      dedans = true; dernier = t;
      if (debut) {
        dernierFrottement = t;
        if (vitesse >= SEUIL_IMPACT) emettre({ ...qualifier(bilan.x, bilan.z, nx, nz, p), vitesse, glisse, x: bilan.x, z: bilan.z, nx, nz, genre: "impact" });
      } else if (glisse >= SEUIL_GLISSE && t - dernierFrottement >= PAUSE_FROTTEMENT) {
        dernierFrottement = t;
        emettre({ ...qualifier(bilan.x, bilan.z, nx, nz, p), vitesse: 0, glisse, x: bilan.x, z: bilan.z, nx, nz, genre: "frottement" });
      }
    },
    get dedans() { return dedans; },
  };
}

// What a wall is made of, by the room one stands in: its floor says it (the plan has no wall material of its own); a room without a known floor, its kind.
export const MATERIAU_MUR_PAR_SOL = { pierre: "pierre", beton: "beton", brique: "brique", gravier: "brique", terre: "brique", carreaux: "carreaux", terrazzo: "enduit", tapis: "enduit", chene: "bois" };
export const MATERIAU_MUR_PAR_GENRE = { contenu: "enduit", transit: "pierre", exterieur: "brique" };
// What a piece of decor is made of, by its type; a type that is not here is wood when it is low or the room's floor is oak, else metal.
export const MATERIAU_DECOR = {
  "porte-parapluie": "metal", "lampe-a-bras": "metal", chaise: "bois", echelle: "bois", tabouret: "bois", banc: "pierre", "banc-du-ciel": "pierre", escabeau: "metal",
  platane: "bois", cerisier: "bois", pompe: "metal", lampadaire: "metal", radiateur: "metal", agrandisseur: "metal", chariot: "bois", placard: "bois",
  "porte-fermee": "metal", porte: "bois", grille: "metal", "grille-eau": "metal",
};

/**
 * Says what a contact touched, from the plan: { decor, meubles ({ nom: [x0, z0, x1, z1] }), cloisons ([{ rect }]), fenetres, salleDe(x, z) -> { id, genre, sol } | null }.
 * The decor that blocks (`bloque` or `ferme`) is looked for first, then the furniture, the cloisons, the panes of the windows, and the walls last.
 * -> qualifier(x, z, nx, nz, p) -> { type, materiau, salle }
 */
export function creerQualificateur({ decor = [], meubles = {}, cloisons = [], fenetres = [], salleDe = () => null }) {
  const bloquants = decor.filter(d => (d.bloque || d.ferme) && !d.suspendue).map(d => { const w = d.w ?? 1, q = d.d ?? 1; return { d, r: [d.x - w / 2, d.z - q / 2, d.x + w / 2, d.z + q / 2] }; });
  const dans = (r, x, z, m) => x >= r[0] - m && x <= r[2] + m && z >= r[1] - m && z <= r[3] + m;
  const distSegment = (f, x, z) => {
    const vx = f.x1 - f.x0, vz = f.z1 - f.z0, l2 = vx * vx + vz * vz;
    const k = l2 > 0 ? Math.max(0, Math.min(1, ((x - f.x0) * vx + (z - f.z0) * vz) / l2)) : 0;
    return Math.hypot(x - (f.x0 + k * vx), z - (f.z0 + k * vz));
  };
  return function qualifier(x, z, nx, nz, p) {
    const s = salleDe(p.x, p.z), salle = s ? s.id : null;
    const mur = s ? (MATERIAU_MUR_PAR_SOL[s.sol] || MATERIAU_MUR_PAR_GENRE[s.genre] || "enduit") : "enduit";
    let meilleur = null, dmin = Infinity;                                   // the nearest piece of decor to the point touched, within 6 cm
    for (const b of bloquants) if (dans(b.r, x, z, 0.06)) {
      const d = Math.hypot((b.r[0] + b.r[2]) / 2 - x, (b.r[1] + b.r[3]) / 2 - z);
      if (d < dmin) { dmin = d; meilleur = b.d; }
    }
    if (meilleur) {
      const t = meilleur.type || "";
      const type = meilleur.ferme || /^(porte|porte-fermee|placard)$/.test(t) ? "porte" : /grille/.test(t) ? "grille" : "meuble";
      return { type, materiau: MATERIAU_DECOR[t] || (((s && s.sol === "chene") || (meilleur.h ?? 1) < 1.2) ? "bois" : "metal"), salle };
    }
    for (const nom in meubles) if (dans(meubles[nom], x, z, 0.06)) return { type: "meuble", materiau: "bois", salle };
    for (const c of cloisons) if (c.rect && dans(c.rect, x, z, 0.06)) return { type: "cloison", materiau: "enduit", salle };
    for (const f of fenetres) if (!f.claustra && !f.fente && f.ouverte !== true && distSegment(f, x, z) < 0.4) return { type: "vitre", materiau: "verre", salle };
    return { type: "mur", materiau: mur, salle };
  };
}
