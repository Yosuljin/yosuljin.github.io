// What the museum writes on its walls and shows on its screen, drawn once into 2D canvases (the drawing makes textures
// of them), and the site's colour tokens read from the page. The tier 1 and 2 drawing (rendu-lieu.js) reads them from
// here; the tier 0 drawing (rendu.js) keeps its own copies, word for word, so that the museum of today is not reopened.
import { tx as mot } from "./textes.js?v=20261103-r1";
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
// Colours are the site's tokens (styles.css 02), read from the body; the hex values are their fallbacks.
const FALLBACK = { "--accent": "#ff5fa2", "--acc-aether": "#ffd25a", "--acc-dev": "#2ee8ff", "--acc-photo": "#ff9d3a", "--acc-writing": "#e86bff",
  "--acc-worlds": "#7a6cff", "--acc-worlds-text": "#a89cff", "--acc-games": "#5cf0bd", "--sakura": "#ffd1e3", "--rose": "#ff8cc0", "--paper": "#f6eef2", "--dim": "#a48d9e" };
/** A token (or a "#rrggbb") as sRGB in 0..1. */
export const token = name => {
  if (name.startsWith("#")) return hex(name);
  let v = "";
  try { v = getComputedStyle(document.body).getPropertyValue(name).trim(); } catch {}
  return hex(/^#[0-9a-f]{6}$/i.test(v) ? v : FALLBACK[name] || "#ffffff");
};
/** sRGB (0..1) to linear light, the space the drawing computes in. */
export const lineaire = c => c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
/** A token in linear light. */
export const tokenLin = name => lineaire(token(name));
export const font = name => { try { return getComputedStyle(document.body).getPropertyValue(name).trim(); } catch { return ""; } };

/** Lines of text, centred, white on transparent: [{ text, family, size, weight?, spacing?, lead?, alpha? }]. */
export function signCanvas(lines) {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  const fontOf = l => `${l.weight || 400} ${l.size}px ${l.family}`;
  let w = 0, h = 0;
  for (const l of lines) { x.font = fontOf(l); x.letterSpacing = l.spacing || "0px"; w = Math.max(w, x.measureText(l.text).width); h += l.size * (l.lead || 1.25); }
  c.width = Math.ceil(w + 48); c.height = Math.ceil(h + 24);
  let y = 12;
  for (const l of lines) {
    x.font = fontOf(l); x.letterSpacing = l.spacing || "0px"; x.fillStyle = "#fff"; x.textBaseline = "top"; x.textAlign = "center";
    x.globalAlpha = l.alpha ?? 1;
    x.fillText(l.text, c.width / 2, y + l.size * ((l.lead || 1.25) - 1) / 2);
    y += l.size * (l.lead || 1.25);
  }
  return c;
}

/** Frame's screen (D169): its page, in the site's style — a page of the site, not a store's. Drawn once, 16:9. */
export function ecranCanvas(SERIF, MONO, SANS, teinte) {
  const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
  const x = c.getContext("2d"), t = `rgb(${teinte.map(v => Math.round(v * 255)).join(",")})`;
  const g = x.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, "#0b0812"); g.addColorStop(1, "#05040a");
  x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
  const r = x.createRadialGradient(940, 300, 20, 940, 300, 520);
  r.addColorStop(0, "rgba(92,240,189,.16)"); r.addColorStop(1, "rgba(92,240,189,0)");
  x.fillStyle = r; x.fillRect(0, 0, 1280, 720);
  x.fillStyle = "rgba(255,255,255,.06)"; x.fillRect(0, 0, 1280, 64);
  x.textBaseline = "middle"; x.fillStyle = "#f6eef2";
  x.font = `500 22px ${MONO}`; x.letterSpacing = "5px"; x.fillText("YOSULJIN", 48, 32);
  x.fillStyle = t; x.fillText(mot("GAME DEVELOPMENT"), 980, 32);
  x.textBaseline = "alphabetic"; x.letterSpacing = "6px"; x.font = `500 22px ${MONO}`; x.fillStyle = t;
  x.fillText(mot("JEU VIDÉO · TITRE PROVISOIRE"), 96, 190);
  x.letterSpacing = "0px"; x.font = `400 190px ${SERIF}`; x.fillStyle = "#f6eef2"; x.fillText("Frame", 88, 360);
  x.font = `italic 400 48px ${SERIF}`; x.fillStyle = "rgba(246,238,242,.72)"; x.fillText(mot("Mon premier jeu vidéo."), 96, 432);
  x.font = `400 28px ${SANS}`; x.fillStyle = "rgba(246,238,242,.62)";
  x.fillText(mot("Conception et atelier en cours."), 96, 492);
  x.strokeStyle = t; x.lineWidth = 3; x.strokeRect(96, 548, 520, 72);
  x.font = `500 24px ${MONO}`; x.letterSpacing = "6px"; x.fillStyle = t; x.fillText(mot("MONDE ET RÉCIT EN CONSTRUCTION"), 132, 594);
  x.strokeStyle = "rgba(92,240,189,.55)"; x.lineWidth = 4;
  for (const [cx, cy, sx, sy] of [[760, 160, 1, 1], [1184, 160, -1, 1], [760, 600, 1, -1], [1184, 600, -1, -1]]) {
    x.beginPath(); x.moveTo(cx, cy + 60 * sy); x.lineTo(cx, cy); x.lineTo(cx + 60 * sx, cy); x.stroke();
  }
  x.font = `400 120px ${SERIF}`; x.fillStyle = "rgba(92,240,189,.85)"; x.textAlign = "center"; x.fillText("F", 972, 420);
  return c;
}

// ---------- What a plan's decor says and the room names (lieu-objets.js, tiers 1 and 2) ----------
/**
 * The text of an inscription of the decor, from its size and its rank in its room (the plan carries no text): the large one is the museum's
 * title, the small one the hanzi of the lexicon (世界之間, "between the worlds"), any other the name of its room. Lines as signCanvas reads them.
 */
export function texteInscription(polices, salle, rang, h, texte, lettres) {
  const chaux = [0.9, 0.88, 0.84];
  if (Array.isArray(texte) && texte.length) {     // the plan says the words and the height of the letters (cm): ten pixels to the centimetre, a line of capitals about 0.7 of its body
    const cm = texte.map((_, i) => (Array.isArray(lettres) ? lettres[Math.min(i, lettres.length - 1)] : 6) || 6), px = cm.map(v => Math.round(v * 10));
    const lignes = texte.map((t, i) => (i === 0 ? { text: t, family: polices.SERIF, size: px[i], spacing: "2px" } : { text: t, family: polices.MONO, size: px[i], weight: 500, spacing: "3px", alpha: 0.85 }));
    const hauteurPx = px.reduce((s, v) => s + v * 1.25, 24);
    return { lignes, couleur: chaux, k: 0.25, hauteur: hauteurPx * (cm[0] / 100) / (0.7 * px[0]) };
  }
  if (h >= 1.5 && rang === 1) return { lignes: [{ text: "YOSULJIN", family: polices.SERIF, size: 120 }, { text: mot("LE MUSÉE · ENTRE LES MONDES"), family: polices.MONO, size: 26, weight: 500, spacing: "6px", alpha: 0.8 }], couleur: chaux, k: 0.3 };
  if (h < 1) return { lignes: [{ text: "世界之間", family: '"Yosuljin Hanzi", serif', size: 120 }], couleur: chaux, k: 0.22 };
  return { lignes: [{ text: ((salle && (salle.court || salle.nom)) || "").toUpperCase(), family: polices.SERIF, size: 96 }], couleur: chaux, k: 0.25 };
}

/** A room's name engraved discreetly on the wall it is seen from at arrival: mur = { x, z, nx, nz, y } (the face of the wall, its normal toward the viewer). */
export function titreDeSalle(salle, mur, polices, teinte) {
  return {
    lines: [{ text: (salle.nom || salle.court || "").toUpperCase(), family: polices.SERIF, size: 96, alpha: 0.7 }],
    center: [mur.x + mur.nx * 0.012, mur.y, mur.z + mur.nz * 0.012], right: [mur.nz, 0, -mur.nx], h: 0.25, col: teinte(salle.teinte || "--accent"), k: 0.9, haut: true, salle: salle.id,
  };
}

/**
 * The signs of each room packed in one canvas per room: [{ salle, canvas, entrees: [{ i, u0, v0, u1, v1 }] }], `i` the index in `signes`.
 * A room not in view draws none of its signs; a room in view binds one texture for all of them.
 */
export function atlasDeSignes(signes, { largeur = 2048, gouttiere = 32 } = {}) {
  const parSalle = new Map();
  signes.forEach((s, i) => { if (!s.billboard) { if (!parSalle.has(s.salle)) parSalle.set(s.salle, []); parSalle.get(s.salle).push({ i, c: signCanvas(s.lines) }); } });
  const sortie = [];
  for (const [salle, liste] of parSalle) {
    let x = 0, y = 0, ligne = 0;
    const place = liste.map(({ i, c }) => {
      if (x + c.width > largeur) { x = 0; y += ligne + gouttiere; ligne = 0; }
      const p = { i, c, x, y }; x += c.width + gouttiere; ligne = Math.max(ligne, c.height); return p;
    });
    const hauteur = Math.max(1, Math.pow(2, Math.ceil(Math.log2(y + ligne))));
    const canvas = document.createElement("canvas"); canvas.width = largeur; canvas.height = hauteur;
    const g = canvas.getContext("2d");
    const entrees = place.map(p => { g.drawImage(p.c, p.x, p.y); return { i: p.i, u0: p.x / largeur, v0: p.y / hauteur, u1: (p.x + p.c.width) / largeur, v1: (p.y + p.c.height) / hauteur }; });
    sortie.push({ salle, canvas, entrees });
  }
  return sortie;
}

/** The painted board of the workshop: fifteen tools drawn at their size, four of them only outlines (what is missing). Opaque, 1024 x 512. */
export function outilsCanvas() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const x = c.getContext("2d"), VIDES = [0, 7, 11, 14];
  x.fillStyle = "#1b1511"; x.fillRect(0, 0, 1024, 512);
  const outils = [
    () => { x.rect(-50, -6, 100, 12); x.rect(-20, -18, 40, 12); x.rect(-30, 6, 60, 10); },                         // pliers
    () => { x.rect(-6, -12, 12, 80); x.rect(-34, -50, 68, 38); },                                                   // hammer
    () => { x.moveTo(-60, -30); x.lineTo(60, -30); x.lineTo(60, 30); x.lineTo(-60, -10); x.closePath(); x.rect(-60, 30, 120, 6); },   // saw
    () => { x.moveTo(-60, -20); x.lineTo(60, 20); x.lineTo(60, 8); x.lineTo(-48, -26); x.closePath(); x.moveTo(-60, 20); x.lineTo(60, -20); x.lineTo(60, -8); x.lineTo(-48, 26); x.closePath(); },   // scissors
    () => { x.rect(-70, -9, 140, 18); },                                                                            // rule
    () => { x.rect(-8, -62, 16, 70); x.rect(-14, 8, 28, 20); x.moveTo(-14, 28); x.lineTo(14, 28); x.lineTo(8, 56); x.lineTo(-8, 56); x.closePath(); },   // brush
    () => { x.moveTo(-50, -50); x.lineTo(-30, -50); x.lineTo(-30, 30); x.lineTo(50, 30); x.lineTo(50, 50); x.lineTo(-50, 50); x.closePath(); },   // set-square
    () => { x.rect(-70, -9, 140, 18); x.arc(0, 0, 6, 0, 6.3); },                                                    // level
    () => { x.rect(-70, -7, 100, 14); x.rect(30, -4, 40, 8); },                                                     // file
    () => { x.rect(-70, -7, 50, 14); x.rect(-20, -3, 80, 6); },                                                     // screwdriver
    () => { x.arc(0, 0, 40, 0, 6.3); x.rect(40, -10, 30, 20); },                                                    // tape
    () => { x.moveTo(-60, -10); x.lineTo(30, -10); x.lineTo(60, 0); x.lineTo(30, 10); x.lineTo(-60, 10); x.closePath(); },   // knife
    () => { x.moveTo(0, -60); x.lineTo(30, 60); x.lineTo(20, 60); x.lineTo(0, -40); x.lineTo(-20, 60); x.lineTo(-30, 60); x.closePath(); },   // compass
    () => { x.moveTo(-70, -6); x.lineTo(50, -6); x.lineTo(70, 0); x.lineTo(50, 6); x.lineTo(-70, 6); x.closePath(); },   // pencil
    () => { x.rect(-40, -6, 80, 12); x.moveTo(40, -6); x.lineTo(78, 0); x.lineTo(40, 6); x.closePath(); },           // awl
  ];
  outils.forEach((trace, i) => {
    const cx = 102 + (i % 5) * 205, cy = 85 + Math.floor(i / 5) * 170;
    x.save(); x.translate(cx, cy);
    x.beginPath(); trace();
    if (VIDES.includes(i)) { x.setLineDash([8, 7]); x.strokeStyle = "rgba(200,188,165,.5)"; x.lineWidth = 3; x.stroke(); } else { x.fillStyle = "rgba(205,193,170,.8)"; x.fill(); }
    x.restore();
  });
  return c;
}
