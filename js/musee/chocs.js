// What the body and the house make when they touch: the contacts of the walk (a shoulder against a wall, a slide along plaster, a knock on glass, a
// bronze grating) and the small life of the building (a latch, a radiator, a pipe, water in a downpipe, a door far away, a drop). Pure module: no DOM, no Web Audio,
// no Math.random, no clock; Node plays it, the bench measures it. espace.js puts the samples in the room (jouerChoc, jouerVie).
// - rendreChoc(ev, graine) -> Float32Array, mono, 48 kHz, for the contact `ev` of the walk's contract:
//     ev = { type: "mur"|"cloison"|"meuble"|"porte"|"vitre"|"grille", materiau: text, vitesse (m/s, normal), glisse (m/s, along), x, z, nx, nz, salle }.
//   An impact when the normal speed is 0.3 m/s or more, a stretch of rubbing when it is not and the slide is 0.2 m/s or more, a sudden stop (a body thump added)
//   from 2.8 m/s. The sound is modal: damped sines whose pitches, decays and ratios belong to the material, struck by a contact that is brighter the faster it
//   goes, plus filtered noise; the level is then SET, not hoped for: the A-weighted level of the loudest 125 ms of the sample is brought to the law
//   niveauCible(ev), so the sample is what the output hears at 1 m before the room (the same scale as the footsteps' NIVEAU_PAS_DBFS).
// - rendreVie(genre, graine) -> the same for the building's life, at the level of VIE[genre].
// Every number is a starting value for the ear (the table to adjust by listening); the judges are etape4-lot-c.mjs and etape4-correcteur.mjs (the materials, the body, the draws, the rubbing: D170 (d) 284, 285).
import { mulberry32, gauss, biquad } from "./pas.js?v=20261103-r1";

export const SR_CHOC = 48000;
export const MATERIAUX_CHOC = ["platre", "beton", "brique", "pierre", "chene", "metal", "verre", "tissu"];
export const TYPES_CHOC = ["mur", "cloison", "meuble", "porte", "vitre", "grille"];
export const SEUIL_IMPACT = 0.3, SEUIL_FROTTEMENT = 0.2, SEUIL_ARRET = 2.8;     // m/s
export const DUREE_MAX_CHOC = 1.2;                                              // s: no contact sample is longer
export const DUREE_FROTTEMENT = 0.17, DUREE_FROTTEMENT_MIN = 0.14, DUREE_FROTTEMENT_MAX = 0.2;      // s: a grain of rubbing lasts between the two (drawn); the walk asks for one every 80 ms at most, so two overlap by half
export const AVANCE_FROTTEMENT_MAX = 0.016;                                     // s: a grain may start up to this late inside its sample (a lead-in of silence), so the flow has no beat at the walk's rate
export const CRETE_MAX = 0.0708;                                                // linear (-23 dBFS): the raw peak of a sample never goes above it, whatever the law asks
const METAL_SEC = 0.25, VETU = 0.4;                                         // the decays of struck iron (x), the cut-off of a clothed contact (x)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dbLin = db => Math.pow(10, db / 20);

// ---------- The materials ----------
// modes: [Hz, relative level, decay constant s] (the amplitude falls as exp(-t / tau): 60 dB in 6.9 tau). fc: the cut-off Hz of the contact at 2 m/s (a harder
// contact is brighter; it rises as v^0.6). bruit: [Hz, Q, decay s, level]: the burst of noise of the touch. niveau: the sample's A-weighted level at 2 m/s, dBFS(A) at 1 m.
// Why these levels: the footsteps sit at -56..-50 dBFS(A) (M4) and the bed at -66; a body that touches a wall is a little more than a step, never a game's hit.
const MATERIAUX = {
  platre: { modes: [[190, 1, 0.078], [330, 0.9, 0.065], [520, 0.75, 0.052], [850, 0.55, 0.039]], fc: 900, bruit: [1300, 0.7, 0.02, 0.3], corps: [1.1, 1], niveau: -50.5 },
  beton: { modes: [[135, 1, 0.016], [250, 0.85, 0.014], [430, 0.65, 0.01], [780, 0.45, 0.007]], fc: 900, bruit: [1400, 0.7, 0.01, 0.2], corps: [0.9, 0.6], niveau: -50.5 },
  brique: { modes: [[270, 1, 0.029], [470, 0.6, 0.024], [820, 0.4, 0.019], [1400, 0.25, 0.014], [2200, 0.12, 0.011]], fc: 1300, bruit: [2300, 0.7, 0.02, 1.8], corps: [0.9, 1], niveau: -50.5 },
  pierre: { modes: [[310, 1, 0.055], [600, 0.9, 0.048], [1100, 0.8, 0.04], [1800, 0.7, 0.032], [2800, 0.55, 0.026]], fc: 3500, bruit: [2800, 0.9, 0.016, 0.8], corps: [1.3, 1], niveau: -50 },
  chene: { modes: [[185, 1, 0.09], [300, 0.75, 0.08], [480, 0.6, 0.07], [770, 0.4, 0.05], [1200, 0.25, 0.035]], fc: 1400, bruit: [1100, 0.8, 0.03, 0.9], corps: [1.35, 1], niveau: -50.5 },
  metal: { modes: [[430, 1, 0.35], [1150, 0.8, 0.3], [2150, 0.6, 0.22], [3400, 0.4, 0.15], [4700, 0.2, 0.1]], fc: 3500, bruit: [3200, 1, 0.008, 0.35], niveau: -49.5 },
  verre: { modes: [[260, 1, 0.16], [690, 0.9, 0.14], [1550, 0.75, 0.1], [2900, 0.6, 0.08], [4600, 0.4, 0.05]], fc: 4200, bruit: [4200, 1, 0.006, 0.4], niveau: -50 },
  tissu: { modes: [[130, 1, 0.035], [220, 0.6, 0.028]], fc: 340, bruit: [480, 0.5, 0.045, 1], corps: [0.45, 1], niveau: -52 },
};
// What each kind of thing adds to its material, and its level offset (dB). creux: a mode of the thing itself (a drum of plasterboard, a door's panel, a box).
// mat: the material when the contact names none. sourd: the contact is softened (cut-off x). tau: the decays x (a grating is "mat": it rings less than a bell).
const TYPES = {
  mur: { mat: "platre", niveau: 0 },
  cloison: { mat: "platre", niveau: 0, creux: [115, 0.7, 0.13] },
  meuble: { mat: "chene", niveau: 0, creux: [195, 0.9, 0.09], creuxDeBois: true },     // the hollow of a wooden box: only oak has it (a stone bench, an iron stand do not)
  porte: { mat: "chene", niveau: 0.5, creux: [135, 0.9, 0.17], cadre: [2500, 0.25, 0.01, 0.009] },
  vitre: { mat: "verre", niveau: -1, creux: [190, 1, 0.12], sourd: 0.4 },
  grille: { mat: "metal", niveau: -0.5, tau: 0.35, sourd: 0.7, corps: 0.6 },     // a grating is walked on and struck at the foot: little of the body in it
};
// The rubbing along a surface: [Hz, Q, level dBFS(A) at 1 m/s, depth of the stick-slip 0..1, its rate Hz].
const FROTTEMENTS = {
  platre: [1000, 0.9, -61, 0.3, 40], beton: [1200, 0.9, -61, 0.3, 45], brique: [1400, 0.9, -61, 0.35, 50], pierre: [1800, 0.9, -60, 0.35, 55],
  chene: [620, 1, -61, 0.6, 55], metal: [2400, 1.5, -59, 0.45, 70], verre: [3000, 2, -60, 0.5, 80], tissu: [380, 0.7, -62, 0.2, 30],
};
const MATERIAU_DE_TYPE = { mur: "platre", cloison: "platre", meuble: "chene", porte: "chene", vitre: "verre", grille: "metal" };

/** The material a word names (accents and case ignored), or null: "enduit à la chaux" is platre, "chêne" and "parquet" chene, "laiton" metal, "moquette" tissu. */
export function materiauDe(texte) {
  if (typeof texte !== "string") return null;
  const t = texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (MATERIAUX[t]) return t;
  if (/platre|chaux|enduit|crepi|stuc/.test(t)) return "platre";
  if (/beton|ciment/.test(t)) return "beton";
  if (/brique/.test(t)) return "brique";
  if (/pierre|marbre|granit|calcaire|dalle|terrazzo|gravier|gres|carreau|carrelage|faience|ceramique/.test(t)) return "pierre";       // tiles on a wall ring like stone
  if (/chene|bois|parquet|noyer|sapin|menuiserie|huisserie|boiserie/.test(t)) return "chene";
  if (/bronze|laiton|metal|acier|fonte|zinc|fer\b|cuivre/.test(t)) return "metal";
  if (/verre|vitr|miroir/.test(t)) return "verre";
  if (/tissu|tapis|rideau|moquette|coco|feutre|cuir|livre|papier|toile/.test(t)) return "tissu";
  return null;
}
/** The material of a contact: the one it names, else its kind's (wall and partition: plaster, furniture and door: oak, pane: glass, grating: metal). */
export const materiauDuChoc = ev => materiauDe(ev && ev.materiau) || MATERIAU_DE_TYPE[ev && ev.type] || "platre";
/** "impact", "arret" (a sudden stop), "frottement", or null when the contact is too weak to sound (under 0.3 m/s normal and under 0.2 m/s of slide). */
export function genreDeChoc(ev) {
  const v = Number.isFinite(ev && ev.vitesse) ? Math.abs(ev.vitesse) : 0, g = Number.isFinite(ev && ev.glisse) ? Math.abs(ev.glisse) : 0;
  if (v >= SEUIL_ARRET) return "arret";
  if (v >= SEUIL_IMPACT) return "impact";
  return g >= SEUIL_FROTTEMENT ? "frottement" : null;
}
/** The law of level, dBFS(A) of the loudest 125 ms at 1 m: an impact is 16 log10(v / 2) from its material's level at 2 m/s (v clamped to 0.3..4.5: the walk never goes faster), rubbing 14 log10(slide) from its own. */
export function niveauCible(ev) {
  const genre = genreDeChoc(ev) || "impact", mat = materiauDuChoc(ev), T = TYPES[ev && ev.type] || TYPES.mur;
  if (genre === "frottement") { const g = clamp(Math.abs(Number.isFinite(ev.glisse) ? ev.glisse : 0.2), 0.2, 3); return FROTTEMENTS[mat][2] + 14 * Math.log10(g) + (T.niveau || 0) * 0.5; }
  const v = clamp(Math.abs(Number.isFinite(ev && ev.vitesse) ? ev.vitesse : 0.3), 0.3, 4.5);
  return MATERIAUX[mat].niveau + (T.niveau || 0) + 16 * Math.log10(v / 2);
}

// ---------- The level, measured the way the bench measures it ----------
// The A weighting (the bilinear transform of the standard's poles, 0 dB at 1 kHz) and the loudest 125 ms mean-square window: the same figure as lib.mjs' picFenetre.
const bil = (num, den, sr) => {
  const k = 2 * sr, [n2, n1, n0] = num, [d2, d1, d0] = den;
  const b0 = n2 * k * k + n1 * k + n0, b1 = 2 * n0 - 2 * n2 * k * k, b2 = n2 * k * k - n1 * k + n0, a0 = d2 * k * k + d1 * k + d0, a1 = 2 * d0 - 2 * d2 * k * k, a2 = d2 * k * k - d1 * k + d0;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
};
const coefsCache = new Map();
function coefsA(sr) {
  let c = coefsCache.get(sr);
  if (c) return c;
  const W = f => 2 * Math.PI * f, f1 = 20.598997, f2 = 107.65265, f3 = 737.86223, f4 = 12194.217;
  const sections = [bil([1, 0, 0], [1, 2 * W(f1), W(f1) ** 2], sr), bil([1, 0, 0], [1, 2 * W(f4), W(f4) ** 2], sr), bil([0, 0, 1], [1, W(f2) + W(f3), W(f2) * W(f3)], sr)];
  const w = 2 * Math.PI * 1000 / sr, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  let mag = 1;
  for (const [b0, b1, b2, a1, a2] of sections) mag *= Math.hypot(b0 + b1 * c1 + b2 * c2, -(b1 * s1 + b2 * s2)) / Math.hypot(1 + a1 * c1 + a2 * c2, -(a1 * s1 + a2 * s2));
  coefsCache.set(sr, c = { sections, g: 1 / mag });
  return c;
}
/** dB (power) of the loudest 125 ms of x seen through the A weighting; -Infinity for silence. */
export function niveauA(x, sr = SR_CHOC) {
  const { sections, g } = coefsA(sr), n = x.length;
  let y = Float64Array.from(x);
  for (const [b0, b1, b2, a1, a2] of sections) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < n; i++) { const xi = y[i], v = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; y[i] = v; x2 = x1; x1 = xi; y2 = y1; y1 = v; } }
  const W = Math.max(1, Math.round(sr * 0.125)), hop = Math.max(1, Math.round(sr * 0.005)), e = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) e[i + 1] = e[i] + (y[i] * g) ** 2;
  let best = 0;
  if (n < W) best = e[n] / W; else for (let i = 0; i + W <= n; i += hop) { const v = (e[i + W] - e[i]) / W; if (v > best) best = v; }
  return best > 0 ? 10 * Math.log10(best) : -Infinity;
}
/** Float32Array of `out[0..n)` scaled so that its loudest A-weighted 125 ms is `cibleDb`, its raw peak never above CRETE_MAX, silent at both ends. */
function fixer(out, n, cibleDb, sr) {
  const x = out.subarray(0, n), nv = niveauA(x, sr);
  let k = Number.isFinite(nv) ? dbLin(cibleDb - nv) : 0, pk = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; }
  if (pk * k > CRETE_MAX) k = CRETE_MAX / pk;
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) buf[i] = x[i] * k;
  buf[0] = 0; buf[n - 1] = 0;
  return buf;
}

// ---------- The pieces ----------
const sinus = (t, a) => (t >= a ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * t / a));       // a smooth start of `a` s
/** Adds a damped sine to out from sample i0: amplitude a, frequency f, decay constant tau (s), by the two-pole recurrence (it starts at zero: no click), smooth start `att` s. */
function mode(out, i0, n, f, a, tau, sr, att = 0.0006) {
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, r = Math.exp(-1 / (sr * tau)), c = 2 * r * Math.cos(w), r2 = r * r, na = Math.max(2, Math.round(att * sr));
  let y1 = a * r * Math.sin(w), y2 = 0, e = 1;
  for (let i = i0; i < n; i++) {
    const k = i - i0;
    out[i] += (k < na ? 0.5 - 0.5 * Math.cos(Math.PI * k / na) : 1) * y2;
    const y = c * y1 - r2 * y2; y2 = y1; y1 = y; e *= r;
    if (e < 1e-5) break;
  }
}
/** Adds a burst of filtered noise: band-pass (f, Q), decay constant tau, level a, from sample i0. */
function rafale(out, i0, n, rng, f, q, tau, a, sr, att = 0.0007) {
  const bp = biquad("bandpass", f, q, sr), k = Math.exp(-1 / (sr * tau));
  let e = 1;
  for (let i = i0; i < n; i++) { out[i] += bp(gauss(rng)) * sinus((i - i0) / sr, att) * e * a; e *= k; if (e < 1e-4) break; }
}
const fondFin = (out, n, sr, ms = 40) => { const m = Math.min(n >> 1, Math.round(sr * ms / 1000)); for (let i = 0; i < m; i++) { const c = 0.5 - 0.5 * Math.cos(Math.PI * i / m); out[n - 1 - i] *= c * c; } };

let travail = new Float64Array(0);
const zone = n => { if (travail.length < n) travail = new Float64Array(n); travail.fill(0, 0, n); return travail; };

// ---------- A contact ----------
function impact(ev, genre, mat, sr, rng) {
  const M = MATERIAUX[mat], T = TYPES[ev.type] || TYPES.mur, v = clamp(Math.abs(Number.isFinite(ev.vitesse) ? ev.vitesse : 0.3), 0.3, 4.5), r = v / 2;
  // A sudden stop grows out of a contact: 0 up to 2.2 m/s, 1 from 3.4 m/s (continuous: a wall touched at 2.79 and at 2.81 m/s sounds alike; genreDeChoc still names "arret" from 2.8).
  const arret = clamp((v - 2.2) / 1.2, 0, 1);
  // Iron that is not a bronze grating (a lamp stand, a stool, a pump, a shut door) is struck dead, not rung like a bell; a clothed body is not a knuckle (the contact is duller).
  const sec = mat === "metal" && ev.type !== "grille" ? METAL_SEC : 1, habille = ev.type === "vitre" || ev.type === "grille" || mat === "tissu" || mat === "verre" ? 1 : VETU;
  const tau = (T.tau || 1) * sec * (0.8 + 0.2 * Math.sqrt(clamp(r, 0.2, 3))), j = rel => 1 + (rng() * 2 - 1) * rel, db = d => dbLin(d * (rng() * 2 - 1));
  const fc = M.fc * Math.pow(r, 0.6) * (T.sourd || 1) * habille;
  const creuxA = T.creux && T.creuxDeBois && mat !== "chene" ? 0.17 : mat === "tissu" ? 0.6 : 1;      // (cloth deadens the hollow of a partition)
  const liste = T.creux ? [...M.modes, [T.creux[0], T.creux[1] * creuxA, T.creux[2]]] : M.modes;
  // Where it is struck changes which modes speak: a tilt across the modes, and ±3 dB on each (two shoulders at the same wall are not the same sound).
  const pente = 1.2 * (rng() * 2 - 1);
  let longest = 0; for (const m of liste) longest = Math.max(longest, m[2] * tau);
  const n = Math.round(sr * clamp(longest * 5.5, 0.13, DUREE_MAX_CHOC)), out = zone(n);
  let k = 0;
  for (const [f, a, t] of liste) {
    const ff = f * j(0.05), lp = 1 / Math.sqrt(1 + Math.pow(ff / fc, 4));
    mode(out, Math.round(rng() * 0.0015 * sr), n, ff, a * lp * db(3) * dbLin(pente * (k++ - 1.5)), t * tau * j(0.2), sr, 0.0012);
  }
  const [bf, bq, bt, bg] = M.bruit;
  rafale(out, 0, n, rng, bf * j(0.08) * Math.pow(r, 0.25), bq, bt * j(0.2), bg * Math.pow(r, 0.5) * 0.6 * (T.sourd ? 0.5 : 1), sr);
  // The body itself: a thump that falls in pitch (a shoulder, a hip), and the cloth of the clothes. A sudden stop is mostly that.
  const [cMul, cTau] = M.corps || [1, 1], corps = (0.6 + 1.0 * arret) * cMul * (T.corps || 1);
  { const f0 = 125 * j(0.15), f1 = 80 * j(0.15), nCh = Math.round(0.07 * sr * j(0.3)), k = Math.exp(-1 / (sr * 0.045 * cTau * j(0.25))), a = corps * Math.pow(clamp(r, 0.15, 1.6), 0.3), na = Math.round(0.002 * sr);
    let ph = Math.PI * rng(), e = 1; for (let i = 0; i < n; i++) { ph += 2 * Math.PI * (i < nCh ? f0 * Math.pow(f1 / f0, i / nCh) : f1) / sr; out[i] += Math.sin(ph) * (i < na ? 0.5 - 0.5 * Math.cos(Math.PI * i / na) : 1) * e * a; e *= k; if (e < 1e-4) break; } }
  if (mat !== "tissu") rafale(out, 0, n, rng, 750 * j(0.1), 0.5, 0.03, (0.5 + 0.7 * arret) * Math.pow(r, 0.4), sr, 0.002);
  if (T.cadre) rafale(out, Math.round((T.cadre[3] + rng() * 0.004) * sr), n, rng, T.cadre[0] * j(0.1), 1.2, T.cadre[2], T.cadre[1] * Math.pow(r, 0.5), sr);       // the frame of a door rattles
  fondFin(out, n, sr);
  return fixer(out, n, niveauCible(ev), sr);
}

// ---------- Rubbing ----------
function frottement(ev, mat, sr, rng) {
  const [f, q, , prof, taux] = FROTTEMENTS[mat], g = clamp(Math.abs(Number.isFinite(ev.glisse) ? ev.glisse : 0.2), 0.2, 3);
  // The grain's length is drawn (0.14 to 0.20 s) and it starts a little late (up to 16 ms of silence first): a flow of grains every 80 ms has no steady beat at 12.5 Hz.
  const n = Math.round((DUREE_FROTTEMENT_MIN + (DUREE_FROTTEMENT_MAX - DUREE_FROTTEMENT_MIN) * rng()) * sr), debut = Math.round(AVANCE_FROTTEMENT_MAX * sr * rng()), out = zone(n);
  const fm = f * (0.8 + 0.2 * Math.min(g, 2)) * (0.9 + 0.2 * rng()), bp = biquad("bandpass", fm, q, sr), lp = biquad("lowpass", fm * 1.9, -3, sr), hab = biquad("bandpass", 650, 0.7, sr), ph0 = rng() * 2 * Math.PI;
  // the stick-slip: a slow, irregular swell (a one-pole low-pass of noise, near `taux` Hz) beats against a regular one
  const a1 = Math.exp(-2 * Math.PI * taux / sr); let lent = 0, ph = ph0;
  const m = n - debut;
  for (let i = debut; i < n; i++) {
    lent = a1 * lent + (1 - a1) * gauss(rng) * 3; ph += 2 * Math.PI * taux * 0.5 / sr;
    const am = clamp(1 - prof * 0.5 + prof * 0.5 * Math.sin(ph) + prof * 0.4 * lent, 0.12, 1.8), hann = Math.sin(Math.PI * (i - debut + 0.5) / m);       // a sine window: its square (the power) is a Hann, whose overlaps add up flat (a Hann in amplitude beat at the walk's rate, ±1.5 dB)
    out[i] = (lp(bp(gauss(rng))) * am + (mat === "tissu" ? 0 : 0.3) * hab(gauss(rng))) * hann;
  }
  return fixer(out, n, niveauCible(ev), sr);
}

/**
 * The samples of a contact. Same event + same seed gives the same samples, always; another seed, another sound. Mono, 48 kHz by default, 0 at both ends,
 * never longer than DUREE_MAX_CHOC. A contact too weak to sound (see genreDeChoc), or whose speeds are not numbers, gives a short silence of 64 samples.
 */
export function rendreChoc(ev, graine = 1, sr = SR_CHOC) {
  const genre = genreDeChoc(ev);
  if (!genre) return new Float32Array(64);
  const mat = materiauDuChoc(ev), rng = mulberry32(Math.imul(graine | 0, 2654435761) + 977);
  return genre === "frottement" ? frottement(ev, mat, sr, rng) : impact(ev, genre, mat, sr, rng);
}

// ---------- The life of the building ----------
// niveau: dBFS(A) of the loudest 125 ms AT THE SOURCE (before the distance and the walls, which take the rest); ref: the distance (m) under which the gain does not rise; y: the height.
export const VIE = {
  depart: { niveau: -52, ref: 1, y: 1.3, duree: 3.4 },
  radiateur: { niveau: -60, ref: 2, y: 0.5, duree: 4.2 },
  tuyau: { niveau: -58, ref: 2, y: 1.8, duree: 2.6 },
  descente: { niveau: -57, ref: 3, y: 1.5, duree: 5.5 },
  porte: { niveau: -53, ref: 3, y: 1.2, duree: 1.6 },
  goutte: { niveau: -55, ref: 1.5, y: 0.9, duree: 0.9 },
};
export const GENRES_VIE = Object.keys(VIE);

function laBase(out, n, rng, sr, liste, tauMul = 1, ampMul = 1, i0 = 0, jf = 0.02) { const j = rel => 1 + (rng() * 2 - 1) * rel; for (const [f, a, t] of liste) mode(out, i0, n, f * j(jf), a * ampMul * dbLin(rng() * 2 - 1), t * tauMul * j(0.1), sr); }
const mesure = (x, n, sr) => niveauA(x.subarray(0, n), sr);

function rendreDepart(rng, sr) {
  const n = Math.round(VIE.depart.duree * sr), j = rel => 1 + (rng() * 2 - 1) * rel, tPorte = 1.9 + rng() * 0.2, iP = Math.round(tPorte * sr);
  // the door: a heavy leaf pushed to, its thump, then the latch (two small metal strokes)
  const porte = new Float64Array(n);
  laBase(porte, n, rng, sr, [[62, 1, 0.1], [118, 0.8, 0.09], [205, 0.5, 0.07], [390, 0.25, 0.05]], 1, 1, iP);
  rafale(porte, iP, n, rng, 650, 0.6, 0.02, 0.4, sr, 0.002);
  const iL = iP + Math.round((0.1 + rng() * 0.04) * sr);
  laBase(porte, n, rng, sr, [[1900, 1, 0.012], [3100, 0.6, 0.008], [2500, 0.5, 0.01]], 1, 0.55, iL);
  laBase(porte, n, rng, sr, [[1500, 1, 0.014], [2700, 0.6, 0.009]], 1, 0.75, iL + Math.round((0.045 + rng() * 0.02) * sr));
  // the street, behind the door: low noise with a slow swell and one vehicle that passes; cut at the stroke, in 14 ms
  const rue = new Float64Array(n), b1 = biquad("bandpass", 380, 0.45, sr), b2 = biquad("lowpass", 1700, -3, sr), v = biquad("bandpass", 320, 1.2, sr);
  const fv = 0.9 + rng() * 0.5, t0v = 0.5 + rng() * 0.5; let lp = 0, ph = rng() * 6.28;
  const cut = Math.round(0.014 * sr);
  for (let i = 0; i < iP + cut && i < n; i++) {
    const t = i / sr; lp = 0.99985 * lp + 0.00015 * gauss(rng) * 5; ph += 2 * Math.PI * 0.35 / sr;
    const sw = clamp(0.8 + 0.3 * Math.sin(ph) + 0.4 * lp, 0.3, 1.5), pass = Math.exp(-Math.pow((t - t0v - 0.5) / (fv * 0.35), 2));
    let s = b2(b1(gauss(rng))) * sw + v(gauss(rng)) * pass * 0.9;
    if (i >= iP) s *= 0.5 + 0.5 * Math.cos(Math.PI * (i - iP) / cut);
    rue[i] = s * sinus(t, 0.5);
  }
  const lp1 = mesure(porte, n, sr), lr = mesure(rue, n, sr), out = new Float64Array(n);
  const kp = dbLin(VIE.depart.niveau - lp1), kr = dbLin(VIE.depart.niveau - 9 - lr);
  for (let i = 0; i < n; i++) out[i] = porte[i] * kp + rue[i] * kr;
  fondFin(out, n, sr, 120);
  return fixer(out, n, VIE.depart.niveau, sr);
}
function rendreGoutte(rng, sr) {
  const n = Math.round(VIE.goutte.duree * sr), out = zone(n), j = rel => 1 + (rng() * 2 - 1) * rel;
  { const f0 = 950 * j(0.12), f1 = f0 * (1.6 + 0.3 * rng()), nCh = Math.round(0.028 * sr), k = Math.exp(-1 / (sr * 0.035 * j(0.15))); let ph = 0, e = 1;
    for (let i = 0; i < n; i++) { ph += 2 * Math.PI * (i < nCh ? f0 * Math.pow(f1 / f0, i / nCh) : f1) / sr; out[i] += Math.sin(ph) * sinus(i / sr, 0.0015) * e; e *= k; if (e < 1e-4) break; } }
  const i2 = Math.round((0.1 + rng() * 0.05) * sr);
  mode(out, i2, n, 520 * j(0.1), 0.18, 0.05, sr, 0.002);
  mode(out, 0, n, 330 * j(0.05), 0.16, 0.14, sr, 0.003);          // the basin under it
  rafale(out, 0, n, rng, 3200, 1, 0.004, 0.12, sr);
  fondFin(out, n, sr, 60);
  return fixer(out, n, VIE.goutte.niveau, sr);
}
function rendreRadiateur(rng, sr) {
  const n = Math.round(VIE.radiateur.duree * sr), out = zone(n), j = rel => 1 + (rng() * 2 - 1) * rel, coups = 2 + Math.floor(rng() * 4);
  let t = 0.1 + rng() * 0.3;
  for (let c = 0; c < coups && t < VIE.radiateur.duree - 0.9; c++) {
    laBase(out, n, rng, sr, [[430, 0.6, 0.08], [900, 1, 0.045], [1650, 0.7, 0.03], [2700, 0.45, 0.02]], j(0.15), dbLin(-4 * rng()), Math.round(t * sr));
    t += 0.22 + rng() * 1.1 * (c + 1) / coups;           // irregular, a little wider as it dies
  }
  fondFin(out, n, sr, 80);
  return fixer(out, n, VIE.radiateur.niveau, sr);
}
function rendreTuyau(rng, sr) {
  const n = Math.round(VIE.tuyau.duree * sr), out = zone(n);
  laBase(out, n, rng, sr, [[118, 1, 0.16], [250, 0.5, 0.11], [540, 0.2, 0.06]], 1, 1, Math.round((0.03 + 0.05 * rng()) * sr), 0.08);        // ±8 % on the notes: the same pipe is not the same knock twice
  const bp = biquad("bandpass", 360 * (0.9 + 0.2 * rng()), 2, sr), bp2 = biquad("bandpass", 940, 3, sr); let lp = 0;
  const i0 = Math.round(0.45 * sr), len = Math.round(1.7 * sr);
  for (let i = 0; i < len && i0 + i < n; i++) { lp = 0.9992 * lp + 0.0008 * gauss(rng) * 6; out[i0 + i] += (bp(gauss(rng)) + 0.4 * bp2(gauss(rng))) * clamp(0.7 + lp, 0.1, 1.6) * Math.pow(Math.sin(Math.PI * i / len), 2) * 0.12; }
  fondFin(out, n, sr, 100);
  return fixer(out, n, VIE.tuyau.niveau, sr);
}
function rendreDescente(rng, sr) {
  const n = Math.round(VIE.descente.duree * sr), out = zone(n), bp = biquad("bandpass", 1100, 0.7, sr), tube = [biquad("bandpass", 380, 14, sr), biquad("bandpass", 770, 14, sr)];
  const dur = VIE.descente.duree; let lp = 0, ph = rng() * 6.28, f = 8 + rng() * 5;
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = Math.pow(Math.sin(Math.PI * clamp(t / dur, 0, 1)), 1.5);
    lp = 0.998 * lp + 0.002 * gauss(rng) * 7; ph += 2 * Math.PI * f / sr;
    const nz = gauss(rng), glou = clamp(0.8 + 0.25 * Math.sin(ph) + 0.35 * lp, 0.2, 1.7);
    out[i] = (bp(nz) * glou + 3 * (tube[0](nz) + 0.7 * tube[1](nz))) * env;
  }
  fondFin(out, n, sr, 150);
  return fixer(out, n, VIE.descente.niveau, sr);
}
function rendrePorte(rng, sr) {
  const n = Math.round(VIE.porte.duree * sr), out = zone(n), j = rel => 1 + (rng() * 2 - 1) * rel;
  laBase(out, n, rng, sr, [[55, 1, 0.14], [105, 0.9, 0.12], [190, 0.55, 0.09], [340, 0.3, 0.06]], 1, 1, Math.round(rng() * 0.01 * sr), 0.08);      // ±8 % on the notes
  rafale(out, 0, n, rng, 600 * j(0.2), 0.6, 0.025, 0.5, sr, 0.003);                                // the leaf's rustle, more of it: the thump alone is nearly the same each time
  rafale(out, Math.round(0.05 * sr), n, rng, 240 * j(0.2), 0.7, 0.18, 0.5, sr, 0.01);              // and the body of the door, which carries a different swell each time
  const iL = Math.round((0.08 + rng() * 0.05) * sr) | 0;
  laBase(out, n, rng, sr, [[1800 * j(0.1), 1, 0.014], [2950, 0.5, 0.009]], 1, 0.4, iL);
  fondFin(out, n, sr, 120);
  return fixer(out, n, VIE.porte.niveau, sr);
}
const GENERATEURS = { depart: rendreDepart, goutte: rendreGoutte, radiateur: rendreRadiateur, tuyau: rendreTuyau, descente: rendreDescente, porte: rendrePorte };
/** The samples of one event of the building's life (a genre of GENRES_VIE), mono, 48 kHz by default, silent at both ends, loudest 125 ms at VIE[genre].niveau dBFS(A). null for an unknown genre. */
export function rendreVie(genre, graine = 1, sr = SR_CHOC) {
  const g = GENERATEURS[genre];
  return g ? g(mulberry32(Math.imul(graine | 0, 2246822519) + 31), sr) : null;
}
