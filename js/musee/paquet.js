// paquet.js — le chargeur du paquet de scène (FORMAT-PAQUET.md). Module ES, aucune dépendance, aucun WebAssembly.
//
// ÉTAT : squelette écrit le 2 novembre 2026, NON LANCÉ (la machine servait à une partie de jeu). Il s'installe à côté de
// rendu-lieu.js dans js/musee/. Trois étages, qui ne se mélangent pas :
//   1. le réseau et le décodage, sur le processeur : chargerManifeste, chargerSalle (rend des octets et des images décodées) ;
//   2. le GPU : televerserSalle (tampons, textures, VAO) ; liberer() rend tout ;
//   3. la perte du contexte : garderContexte (on garde les octets compressés, pas les images décodées, et on reconstruit).
// Ce qui tient à la CSP de musee.html (connect-src 'self', img-src 'self' data:, worker-src 'self', pas de script externe, pas
// de WASM) : tout passe par fetch() de même origine ; les images sont décodées par createImageBitmap(blob), jamais par un <img>
// sur une URL blob: ; la décompression est celle du navigateur (DecompressionStream). À prouver au premier essai (T0).

export const FORMAT = "yosuljin-paquet";
export const VERSION_MAJEURE = 1;

export class ErreurPaquet extends Error {
  constructor(message, cause) { super(message); this.name = "ErreurPaquet"; if (cause) this.cause = cause; }
}

// ---------- 1. Réseau et décodage ----------

/**
 * Les octets d'une adresse, avec la progression. opts.lire (url, opts) remplace le réseau : c'est ce qui permet à Node de
 * jouer le chargeur sur des fichiers du disque (fetch de Node ne lit pas file:).
 */
export async function lireOctets(url, opts = {}) {
  if (typeof opts.lire === "function") return opts.lire(url, opts);
  const rep = await fetch(url, { signal: opts.signal, credentials: "same-origin" });
  if (!rep.ok) throw new ErreurPaquet(`${url} : ${rep.status}`);
  const total = Number(rep.headers.get("content-length")) || 0;
  if (!rep.body || typeof opts.onProgress !== "function") return new Uint8Array(await rep.arrayBuffer());
  const lecteur = rep.body.getReader(), morceaux = [];
  let lu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    lu += value.length;
    opts.onProgress(lu, total);
  }
  const sortie = new Uint8Array(lu);
  let o = 0;
  for (const m of morceaux) { sortie.set(m, o); o += m.length; }
  return sortie;
}

export async function lireJSON(url, opts) {
  const octets = await lireOctets(url, opts);
  try { return JSON.parse(new TextDecoder("utf-8").decode(octets)); }
  catch (e) { throw new ErreurPaquet(`${url} : JSON illisible`, e); }
}

/**
 * Décompresse avec DecompressionStream ("gzip" ou "deflate-raw" : disponible dans les navigateurs depuis mai 2023, MDN).
 * Les autres formats que MDN liste aujourd'hui (brotli, zstd) ne sont pas encore partout : le paquet n'en emploie aucun.
 * Sans DecompressionStream : une erreur claire, et le musée d'aujourd'hui prend la place.
 */
export async function inflater(octets, compression) {
  if (!compression || compression === "aucune") return octets;
  if (compression !== "gzip" && compression !== "deflate-raw") throw new ErreurPaquet(`compression inconnue : ${compression}`);
  if (typeof DecompressionStream !== "function") throw new ErreurPaquet("DecompressionStream absent");
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream(compression));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

/**
 * Défait le prédicteur d'un fichier de lumière ou de sonde (exporter-paquet.py). "plans-delta" : quatre plans d'octets, chacun en différences
 * successives (somme cumulée modulo 256), puis les octets sont remis dans l'ordre des mots (petit-boutiste, comme tous les processeurs
 * visés). "delta-u32" : chaque mot moins son voisin de gauche, par ligne de `largeur` mots. Rend les octets des mots, alignés sur 4.
 */
export function defaireFiltre(octets, filtre, largeur) {
  if (!filtre || filtre === "aucun") return octets;
  if (filtre === "plans-delta") {
    const n = octets.length >> 2, sortie = new Uint8Array(octets.length);
    for (let k = 0; k < 4; k++) {
      let acc = 0;
      const base = k * n;
      for (let i = 0; i < n; i++) { acc = (acc + octets[base + i]) & 255; sortie[4 * i + k] = acc; }
    }
    return sortie;
  }
  if (filtre === "delta-u32") {
    const src = octets.byteOffset % 4 ? octets.slice() : octets;
    const m = new Uint32Array(src.buffer, src.byteOffset, src.length >> 2);
    for (let r = 0; r < m.length; r += largeur) for (let i = 1; i < largeur; i++) m[r + i] = (m[r + i] + m[r + i - 1]) >>> 0;
    return src;
  }
  throw new ErreurPaquet(`filtre inconnu : ${filtre}`);
}

/** Le SHA-256 d'un tampon, en hexadécimal. Seulement pour la QA : crypto.subtle demande un contexte sûr (https ou localhost). */
export async function sha256(octets) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", octets));
  return Array.from(h, b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Une image WebP ou PNG, décodée sans toucher aux valeurs : ni conversion de couleur, ni prémultiplication (nos cartes de
 * normales et de rugosité ne sont pas des couleurs). taille = [l, h] pour décoder déjà réduite (téléphone).
 */
export function decoderImage(octets, mime, taille) {
  const blob = new Blob([octets], { type: mime });
  const o = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
  if (taille) { o.resizeWidth = taille[0]; o.resizeHeight = taille[1]; o.resizeQuality = "high"; }
  return createImageBitmap(blob, o);
}

// ---------- Le manifeste ----------

export async function chargerManifeste(base, opts = {}) {
  const m = await lireJSON(`${base}/manifeste.json`, opts);
  const { erreurs } = validerManifeste(m);
  if (erreurs.length) throw new ErreurPaquet(`manifeste refusé : ${erreurs[0]}`);
  Object.defineProperty(m, "_base", { value: base, enumerable: false });
  return m;
}

/**
 * Les contrôles que Node peut rejouer sans navigateur (un banc le fait sur chaque paquet construit) : version, identifiants
 * uniques, renvois qui tombent juste, bornes numériques. { erreurs, avertissements } ; une erreur interdit de charger.
 */
export function validerManifeste(m) {
  const erreurs = [], avertissements = [];
  const e = t => erreurs.push(t), a = t => avertissements.push(t);
  if (!m || m.format !== FORMAT) { e(`format attendu : ${FORMAT}`); return { erreurs, avertissements }; }
  if (!Array.isArray(m.version) || m.version[0] !== VERSION_MAJEURE) e(`version majeure ${VERSION_MAJEURE} attendue, trouvée ${JSON.stringify(m.version)}`);
  const uniques = (liste, nom) => { const vus = new Set(); for (const x of liste || []) { if (!x || typeof x.id !== "string") e(`${nom} : une entrée sans id`); else if (vus.has(x.id)) e(`${nom} : id en double ${x.id}`); else vus.add(x.id); } return vus; };
  const textures = uniques(m.textures, "textures"), materiaux = uniques(m.materiaux, "materiaux"), salles = uniques(m.salles, "salles");
  for (const t of m.textures || []) {
    if (!t.variantes || !Object.keys(t.variantes).length) e(`texture ${t.id} : aucune variante`);
    for (const [k, v] of Object.entries(t.variantes || {})) if (!(v.w > 0 && v.h > 0 && v.fichier)) e(`texture ${t.id}@${k} : taille ou fichier manquant`);
    if (!["couleur", "normale", "orm", "hauteur", "usure"].includes(t.usage)) a(`texture ${t.id} : usage inconnu ${t.usage}`);
  }
  for (const mat of m.materiaux || []) {
    for (const cle of ["texA", "texN", "texO", "texH", "texUsureM", "texUsureD"]) if (mat[cle] && !textures.has(mat[cle])) e(`materiau ${mat.id} : ${cle} -> texture inconnue ${mat[cle]}`);
    if (mat.relief && !(mat.relief.profondeur_m >= 0 && mat.tuile_m > 0)) e(`materiau ${mat.id} : relief sans tuile_m`);
  }
  for (const s of m.salles || []) {
    if (!s.fichier) e(`salle ${s.id} : fichier manquant`);
    if (!Array.isArray(s.boite) || s.boite.length !== 6 || s.boite.some(v => !Number.isFinite(v))) e(`salle ${s.id} : boite invalide`);
    for (const v of s.voisines || []) if (!salles.has(v)) e(`salle ${s.id} : voisine inconnue ${v}`);
  }
  return { erreurs, avertissements, ids: { textures: textures.size, materiaux: materiaux.size, salles: salles.size } };
}

/** Les mêmes contrôles pour le fichier d'une salle, une fois lu : les renvois vers le manifeste et vers ses propres tampons. */
export function validerSalle(s, m) {
  const erreurs = [], e = t => erreurs.push(t);
  const materiaux = new Set((m.materiaux || []).map(x => x.id));
  const pages = new Set((s.pages_lm || []).map(p => p.id));
  const sondes = s.sondes || [];
  for (const [nom, t] of Object.entries(s.tampons || {})) {
    if (!(t.octets_bruts > 0) || !t.fichier) e(`tampon ${nom} : taille ou fichier manquant`);
    const sec = t.sections || {};
    for (const [k, [d, f]] of Object.entries(sec)) if (!(d >= 0 && f >= d && f <= t.octets_bruts)) e(`tampon ${nom} : section ${k} hors du tampon`);
  }
  const fmt = m.formats_sommets || {};
  for (const lot of s.lots || []) {
    if (!materiaux.has(lot.materiau)) e(`lot ${lot.id} : materiau inconnu ${lot.materiau}`);
    if (!fmt[lot.format]) e(`lot ${lot.id} : format de sommets inconnu ${lot.format}`);
    if (lot.page_lm && !pages.has(lot.page_lm)) e(`lot ${lot.id} : page de lumiere inconnue ${lot.page_lm}`);
    const f = fmt[lot.format];
    const tamp = (s.tampons || {})[lot.sommets && lot.sommets.tampon];
    if (!tamp) { e(`lot ${lot.id} : tampon des sommets inconnu`); continue; }
    if (f && tamp.sections && tamp.sections.sommets) {
      const [d, fin] = tamp.sections.sommets;
      if (lot.sommets.octet + lot.sommets.n * f.stride > fin - d) e(`lot ${lot.id} : sommets hors de leur section`);
    }
    if (lot.indices && tamp.sections && tamp.sections.indices) {
      const [d, fin] = tamp.sections.indices, taille = lot.indices.type === "UNSIGNED_INT" ? 4 : 2;
      if (lot.indices.octet + lot.indices.n * taille > fin - d) e(`lot ${lot.id} : indices hors de leur section`);
      if (lot.indices.n % 3) e(`lot ${lot.id} : le nombre d'indices n'est pas un multiple de 3`);
    }
  }
  for (const p of s.pages_lm || []) {
    if (!(p.w > 0 && p.h > 0 && p.plans && p.plans.length)) e(`page ${p.id} : taille ou plans manquants`);
    if (p.mode === "rnm3" && p.plans.length !== 3) e(`page ${p.id} : rnm3 demande trois plans`);
  }
  for (const so of sondes) {
    if (!so.niveaux || so.niveaux.length < 1 || so.niveaux.length > 6) e(`sonde ${so.id} : de 1 a 6 niveaux`);
    for (const r of so.niveaux || []) if (r.x + r.w > so.atlas[0] || r.y + r.h > so.atlas[1]) e(`sonde ${so.id} : un niveau sort de l'atlas`);
  }
  return erreurs;
}

/** La variante d'une texture pour un palier : "2k" au palier 2, "1k" au palier 1 ; à défaut la plus proche en dessous, puis au-dessus. */
export function choisirVariante(tex, palier) {
  const ordre = palier >= 2 ? ["2k", "4k", "1k", "512"] : ["1k", "512", "2k", "4k"];
  for (const k of ordre) if (tex.variantes[k]) return [k, tex.variantes[k]];
  const k = Object.keys(tex.variantes)[0];
  return [k, tex.variantes[k]];
}

/**
 * Le chargement progressif d'une texture : de la plus petite variante à celle du palier (512 -> 1k -> 2k). Le moteur affiche tout de suite
 * avec la première (la salle est vue dès que sa géométrie, sa lumière et les 512 sont là), puis échange chaque texture contre la suivante
 * quand la visite est commencée. Rend [[clé, variante], ...] ; au palier 1 la suite s'arrête à 1k.
 */
export function suiteDeVariantes(tex, palier) {
  const ordre = ["512", "1k", "2k", "4k"], plafond = palier >= 2 ? 2 : 1;
  const out = [];
  for (let i = 0; i < ordre.length; i++) if (tex.variantes[ordre[i]] && i <= plafond) out.push([ordre[i], tex.variantes[ordre[i]]]);
  if (!out.length) out.push(choisirVariante(tex, palier));
  return out;
}

// ---------- 2. Une salle sur le processeur ----------

/**
 * Charge une salle : son fichier, ses tampons décompressés, ses cartes de lumière et ses sondes (octets bruts), les images
 * de ses matières qui ne sont pas déjà là. N'utilise pas le GPU. opts = { palier, signal, onProgress(fait, total), lire,
 * dejaLa: Set d'ids de textures déjà téléversées, decoder(octets, mime): remplace createImageBitmap (Node, sans image) }.
 */
export async function chargerSalle(m, id, opts = {}) {
  const palier = opts.palier || 2;
  const ent = (m.salles || []).find(s => s.id === id);
  if (!ent) throw new ErreurPaquet(`salle inconnue : ${id}`);
  const base = `${m._base}/${ent.fichier.replace(/\/[^/]*$/, "")}`;
  const json = await lireJSON(`${m._base}/${ent.fichier}`, opts);
  const erreurs = validerSalle(json, m);
  if (erreurs.length) throw new ErreurPaquet(`salle ${id} refusée : ${erreurs[0]}`);
  const fait = { n: 0, total: 0 };
  const avance = () => { if (typeof opts.onProgress === "function") opts.onProgress(fait.n, fait.total); };
  const suivre = async promesse => { fait.total++; avance(); const r = await promesse; fait.n++; avance(); return r; };
  const un = (nomFichier, o = {}) => lireOctets(`${base}/${nomFichier}`, { ...opts, onProgress: undefined, ...o });

  // les tampons de géométrie
  const tampons = {};
  await Promise.all(Object.entries(json.tampons || {}).map(([nom, t]) => suivre((async () => {
    const brut = await inflater(await un(t.fichier), t.compression);
    if (brut.length !== t.octets_bruts) throw new ErreurPaquet(`tampon ${nom} : ${brut.length} octets au lieu de ${t.octets_bruts}`);
    tampons[nom] = brut;
  })())));

  // les pages de lumière : le palier 1 lit les plans « demi » quand le paquet en a
  const pages = {};
  await Promise.all((json.pages_lm || []).map(p => suivre((async () => {
    const fichiers = palier < 2 && p.variantes && p.variantes.demi ? p.variantes.demi.plans : p.plans;
    const dims = palier < 2 && p.variantes && p.variantes.demi ? [p.variantes.demi.w, p.variantes.demi.h] : [p.w, p.h];
    const plans = await Promise.all(fichiers.map(async f => defaireFiltre(await inflater(await un(f.fichier || f), f.compression || p.compression), f.filtre || p.filtre, dims[0])));
    pages[p.id] = { ...p, w: dims[0], h: dims[1], donnees: plans };
  })())));

  // les sondes
  const sondes = [];
  await Promise.all((json.sondes || []).map(s => suivre((async () => {
    sondes.push({ ...s, donnees: defaireFiltre(await inflater(await un(s.fichier), s.compression), s.filtre, s.atlas[0]) });
  })())));

  // les textures des matières de la salle qui ne sont pas encore sur le GPU : on garde les octets compressés (pour reconstruire
  // après une perte de contexte) et l'image décodée
  const vues = new Set(opts.dejaLa || []);
  const besoins = [];
  for (const lot of json.lots || []) {
    const mat = (m.materiaux || []).find(x => x.id === lot.materiau);
    for (const cle of ["texA", "texN", "texO", "texH", "texUsureM", "texUsureD"]) {
      const idTex = mat && mat[cle];
      if (idTex && !vues.has(idTex)) { vues.add(idTex); besoins.push(idTex); }
    }
  }
  const images = {};
  await Promise.all(besoins.map(idTex => suivre((async () => {
    const tex = m.textures.find(t => t.id === idTex);
    const [cle, v] = choisirVariante(tex, palier);
    const octets = await lireOctets(`${m._base}/${v.fichier}`, { ...opts, onProgress: undefined });
    const mime = v.fichier.endsWith(".png") ? "image/png" : "image/webp";
    images[idTex] = { tex, variante: cle, w: v.w, h: v.h, octets, mime, bitmap: await (opts.decoder || decoderImage)(octets, mime) };
  })())));

  return { id, json, tampons, pages, sondes, images, palier };
}

// ---------- 3. Une salle sur le GPU ----------

const TYPES_GL = { BYTE: 0x1400, UNSIGNED_BYTE: 0x1401, SHORT: 0x1402, UNSIGNED_SHORT: 0x1403, INT: 0x1404, UNSIGNED_INT: 0x1405, FLOAT: 0x1406 };
const OCTETS_TYPE = { BYTE: 1, UNSIGNED_BYTE: 1, SHORT: 2, UNSIGNED_SHORT: 2, INT: 4, UNSIGNED_INT: 4, FLOAT: 4 };

/** Un compteur d'octets de mémoire graphique, par poste : la QA le lit (rendu.etat().paquet). */
export function nouveauCompteur() { return { textures: 0, geometrie: 0, lumiere: 0, sondes: 0 }; }

/** Les textures sont partagées entre les salles : un cache avec compte de références. */
export class CacheTextures {
  constructor(gl, compteur) { this.gl = gl; this.compteur = compteur; this.table = new Map(); }
  possede(id) { return this.table.has(id); }
  ids() { return new Set(this.table.keys()); }
  prendre(id) { const e = this.table.get(id); if (e) e.refs++; return e ? e.tex : null; }
  ajouter(id, tex, octets) { this.table.set(id, { tex, refs: 1, octets }); this.compteur.textures += octets; }
  rendre(id) {
    const e = this.table.get(id);
    if (!e || --e.refs > 0) return;
    this.gl.deleteTexture(e.tex);
    this.compteur.textures -= e.octets;
    this.table.delete(id);
  }
}

function parametres(gl, cible, { repeter, mips, aniso }) {
  const ext = gl.getExtension("EXT_texture_filter_anisotropic");
  gl.texParameteri(cible, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(cible, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(cible, gl.TEXTURE_WRAP_S, repeter ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(cible, gl.TEXTURE_WRAP_T, repeter ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  if (ext && aniso > 1) gl.texParameterf(cible, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
}

// usage -> (format interne, format, octets par pixel). Le métal et l'occlusion sont dans « orm » ; la hauteur est seule (R8).
function formatsUsage(gl, usage) {
  switch (usage) {
    case "couleur": return { interne: gl.SRGB8_ALPHA8, format: gl.RGBA, octets: 4, repli: null };
    case "normale": return { interne: gl.RG8, format: gl.RG, octets: 2, repli: { interne: gl.RGBA8, format: gl.RGBA, octets: 4 } };
    case "hauteur": return { interne: gl.R8, format: gl.RED, octets: 1, repli: { interne: gl.RGBA8, format: gl.RGBA, octets: 4 } };
    default: return { interne: gl.RGBA8, format: gl.RGBA, octets: 4, repli: null };   // orm, usure
  }
}

/** Une texture d'image (matière) : stockage immuable, mips par le GPU, repli en RGBA8 si le format à deux canaux est refusé. */
export function televerserImage(gl, img, tex) {
  const f = formatsUsage(gl, tex.usage);
  const niveaux = tex.mips === false ? 1 : Math.floor(Math.log2(Math.max(img.w, img.h))) + 1;
  const essayer = fm => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, niveaux, fm.interne, img.w, img.h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, img.w, img.h, fm.format, gl.UNSIGNED_BYTE, img.bitmap);
    if (niveaux > 1) gl.generateMipmap(gl.TEXTURE_2D);
    parametres(gl, gl.TEXTURE_2D, { repeter: tex.wrap !== "clamp", mips: niveaux > 1, aniso: tex.aniso || 8 });
    return t;
  };
  gl.getError();
  let fm = f, t = essayer(fm);
  if (gl.getError() !== gl.NO_ERROR && f.repli) { gl.deleteTexture(t); fm = f.repli; t = essayer(fm); }
  return { tex: t, octets: Math.round(img.w * img.h * fm.octets * (niveaux > 1 ? 4 / 3 : 1)), repli: fm !== f, interne: fm.interne };
}

/**
 * Une carte brute (lumière ou sonde) : « rgb9e5 » (4 octets par texel, filtrable, pas de mips générés : ils seraient une erreur
 * pour ce format, glGenerateMipmap l'exige coloriable — Khronos), « rgba16f » (8 octets).
 */
export function televerserBrute(gl, w, h, encodage, octets) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  const src = octets.byteOffset % 4 ? octets.slice() : octets;   // une vue de 32 bits veut un départ aligné
  let taille;
  if (encodage === "rgb9e5") {
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB9_E5, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGB, gl.UNSIGNED_INT_5_9_9_9_REV, new Uint32Array(src.buffer, src.byteOffset, w * h));
    taille = w * h * 4;
  } else if (encodage === "rgba16f") {
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.HALF_FLOAT, new Uint16Array(src.buffer, src.byteOffset, w * h * 4));
    taille = w * h * 8;
  } else throw new ErreurPaquet(`encodage de carte inconnu : ${encodage}`);
  parametres(gl, gl.TEXTURE_2D, { repeter: false, mips: false, aniso: 1 });
  return { tex: t, octets: taille };
}

/**
 * Pose la salle sur le GPU. ctx = { palier, cache: CacheTextures, compteur, defauts: { blanc, normale, orm, hauteur, usure } } ;
 * `defauts` : de petites textures de 1x1 (blanc, normale plate, ORM neutre, hauteur moyenne, usure vide) pour les matières qui n'ont pas
 * toutes leurs cartes — le nuanceur n'a qu'un chemin.
 * Rend { lots, pages, sondes, liberer() }. Un lot : { id, materiau, vao, nIndices, typeIndices, decalageIndices, quant, boite,
 * page, categorie } ; le rendu choisit l'ordre et les uniforms.
 */
export function televerserSalle(gl, salle, m, ctx) {
  const compteur = ctx.compteur, cache = ctx.cache;
  const vu = [];   // ids de textures prises, pour les rendre
  const ressources = { tampons: [], textures: [], vaos: [] };

  // la géométrie : un tampon de sommets et un d'indices pour toute la salle
  const geo = salle.json.tampons.geo;
  const brut = salle.tampons.geo;
  const [s0, s1] = geo.sections.sommets, [i0, i1] = geo.sections.indices;
  const vbo = gl.createBuffer(), ibo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, brut.subarray(s0, s1), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, brut.subarray(i0, i1), gl.STATIC_DRAW);
  ressources.tampons.push(vbo, ibo);
  compteur.geometrie += (s1 - s0) + (i1 - i0);

  // les textures des matières (celles qui sont déjà là sont reprises)
  for (const [idTex, img] of Object.entries(salle.images)) {
    const { tex, octets } = televerserImage(gl, img, img.tex);
    cache.ajouter(idTex, tex, octets);
    vu.push(idTex);
    if (img.bitmap && typeof img.bitmap.close === "function") img.bitmap.close();   // le GPU a sa copie
  }
  const dejaPrises = new Set(vu);
  const prendre = id => {
    if (!id) return null;
    const e = cache.table.get(id);
    if (!e) return null;                                   // une image qui n'est pas venue : le défaut prend sa place
    if (!dejaPrises.has(id)) { cache.prendre(id); vu.push(id); dejaPrises.add(id); }
    return e.tex;
  };

  // les cartes de lumière et les sondes
  const pages = {};
  for (const [id, p] of Object.entries(salle.pages)) {
    const plans = p.donnees.map(d => { const r = televerserBrute(gl, p.w, p.h, p.encodage, d); ressources.textures.push(r.tex); compteur.lumiere += r.octets; return r.tex; });
    pages[id] = { ...p, textures: plans, donnees: undefined };
  }
  const sondes = salle.sondes.map(s => {
    const r = televerserBrute(gl, s.atlas[0], s.atlas[1], s.encodage, s.donnees);
    ressources.textures.push(r.tex);
    compteur.sondes += r.octets;
    return { ...s, texture: r.tex, donnees: undefined };
  });

  // les lots : un VAO chacun (le décalage des sommets passe dans les pointeurs, car WebGL2 n'a pas de « base vertex »)
  const lots = (salle.json.lots || []).map(lot => {
    const f = m.formats_sommets[lot.format];
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (const at of f.attributs) {
      gl.enableVertexAttribArray(at.loc);
      gl.vertexAttribPointer(at.loc, at.n, TYPES_GL[at.type], !!at.norm, f.stride, lot.sommets.octet + at.off);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bindVertexArray(null);
    ressources.vaos.push(vao);
    const mat = m.materiaux.find(x => x.id === lot.materiau);
    return {
      id: lot.id, materiau: mat, vao, categorie: lot.categorie || "opaque", page: lot.page_lm || null, boite: lot.boite, quant: lot.quant,
      nIndices: lot.indices.n, typeIndices: TYPES_GL[lot.indices.type || "UNSIGNED_SHORT"], decalageIndices: lot.indices.octet,
      textures: {
        A: prendre(mat.texA) || ctx.defauts.blanc, N: prendre(mat.texN) || ctx.defauts.normale, O: prendre(mat.texO) || ctx.defauts.orm,
        H: prendre(mat.texH) || ctx.defauts.hauteur, UsureM: prendre(mat.texUsureM) || ctx.defauts.usure, UsureD: prendre(mat.texUsureD) || ctx.defauts.usure,
      },
    };
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  return {
    id: salle.id, json: salle.json, lots, pages, sondes, octets: { ...compteur },
    liberer() {
      for (const b of ressources.tampons) gl.deleteBuffer(b);
      for (const t of ressources.textures) gl.deleteTexture(t);
      for (const v of ressources.vaos) gl.deleteVertexArray(v);
      for (const id of vu) cache.rendre(id);
      compteur.geometrie -= (s1 - s0) + (i1 - i0);
      for (const p of Object.values(pages)) compteur.lumiere -= p.w * p.h * (p.encodage === "rgba16f" ? 8 : 4) * p.textures.length;
      for (const s of sondes) compteur.sondes -= s.atlas[0] * s.atlas[1] * (s.encodage === "rgba16f" ? 8 : 4);
    },
  };
}

/** Dessine les lots d'une salle dans l'ordre donné. `poser(lot)` règle les uniforms et les textures ; les VAO sont déjà prêts. */
export function dessinerLots(gl, salleGpu, categorie, poser) {
  let appels = 0;
  for (const lot of salleGpu.lots) {
    if (lot.categorie !== categorie) continue;
    if (poser(lot) === false) continue;
    gl.bindVertexArray(lot.vao);
    gl.drawElements(gl.TRIANGLES, lot.nIndices, lot.typeIndices, lot.decalageIndices);
    appels++;
  }
  gl.bindVertexArray(null);
  return appels;
}

// ---------- 4. La perte du contexte ----------

/**
 * Perdre le contexte n'est plus la fin de la visite : on empêche l'action par défaut, on attend le retour (au plus delaiMs),
 * et reconstruire() refait toutes les ressources à partir des octets gardés (le réseau n'est pas rappelé pour les images :
 * `octets` des images est gardé dans le cache CPU de la salle). Passé le délai, ou si la reconstruction échoue : abandonner(raison),
 * qui est l'ancien finir("perdue") de musee.js. Rend une fonction qui retire les écouteurs.
 */
export function garderContexte(canvas, { reconstruire, abandonner, delaiMs = 4000 }) {
  let minuteur = null, perdu = false;
  const surPerte = e => {
    e.preventDefault();
    perdu = true;
    clearTimeout(minuteur);
    minuteur = setTimeout(() => { if (perdu) abandonner("perdue"); }, delaiMs);
  };
  const surRetour = async () => {
    clearTimeout(minuteur);
    try { await reconstruire(); perdu = false; } catch (err) { abandonner("reconstruction"); }
  };
  canvas.addEventListener("webglcontextlost", surPerte);
  canvas.addEventListener("webglcontextrestored", surRetour);
  return () => { clearTimeout(minuteur); canvas.removeEventListener("webglcontextlost", surPerte); canvas.removeEventListener("webglcontextrestored", surRetour); };
}

/** Le budget que la QA lit : octets de chaque poste, et le total en Mo. */
export function budget(compteur) {
  const total = compteur.textures + compteur.geometrie + compteur.lumiere + compteur.sondes;
  return { ...compteur, totalMo: Math.round(total / 1048576 * 10) / 10 };
}
