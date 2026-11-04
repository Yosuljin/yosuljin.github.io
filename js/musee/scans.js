// The scanned matter, the loader (D170 (d) 380 to 385; CONCEPTION.md 4 and CRITIQUE.md of the scans, lot B). Loaded by rendu-lieu.js with import() AFTER the
// first picture; it reads textures/manifeste.json, downloads the images wave by wave (the room the visitor arrives in first), decodes them, allocates three
// texture arrays (albedo SRGB8_ALPHA8, normal RG8, occlusion and roughness RG8) and sends ONE layer's card per frame at most (bands of 256 rows when a frame
// has run late). A layer is lit only when its three cards are sent and its three mipmaps made: never half a layer.
// The shaders of the place are not changed by one byte: the scanned variants are made from them (lot C, below) and compiled after the first picture, with
// the museum of today as the way back.
//
// A failure never reaches the visitor: one image missing leaves that layer procedural (the others live), a global error (network twice, manifest, GL
// error, out of memory, a late machine) puts the museum of today back and says it once in the console. A lost context ends the museum (musee.js:
// finir("perdue")): there is nothing to rebuild here, the arrays go with the context. The browser without KHR_parallel_shader_compile (Firefox) is
// served too when the place asks (opts.sansExtension: "lier"): the variants are then linked at once, one hitch, once (D170 (d) 388); without that
// option it loads nothing and says why in etat().raison.
//
// The cache of the images (the Cache API, one cache named "scans-1"): the images carry their fingerprint, so an entry is never stale; but an entry the
// manifest no longer names is deleted after each manifest (the two sizes are kept), and an entry that will not decode is deleted so the next visit fetches it
// again. The manifest itself is asked with cache: "no-cache" (revalidated, about 13 KB), so a new set of textures is seen at once whatever the token says.
//
// The shaders (lot C): given opts.shaders ({ solide: {vs, fs}, sol: {vs, fs} }, the place's own) and opts.compiler, the loader makes the scanned variants of them
// (scans-nuanceur.js), compiles them in the background (KHR_parallel_shader_compile; without it, at once, a one-time hitch) and, once they are linked AND a layer is
// lit, programmes() gives them: the place draws with them and calls poser() before each room. A variant that does not build puts the loader out (the place keeps
// the shaders of today) and says what the compiler said through opts.surEchec.
//
// api: tick(maintenant, salle, echelle, moyenne)  once per frame, before the drawing: at most ONE texSubImage3D (or a band), or the mipmaps of a wave
//      programmes()                            { solide, sol } (the linked variants) when they may be drawn, else null (the place keeps its own)
//      poser(prog, salle, miroir)              before the drawing of a room: units 3 to 5, the arrays of numbers (once), uScV, uScW, uScK, uScSol (only those the program declares)
//      etat()                                  what the QA reads; allume; prete(couche); partCachee; tableaux(); detruire()
// Nothing is allocated by a frame once the loading is over (or off): the guard of speed is a few additions.

import { variantes, parametres } from "./scans-nuanceur.js?v=20261103-r1";

const CARTES = ["albedo", "normale", "orm"];
const NOM_CACHE = "scans-1";        // the Cache API cache of the images (confidentialite.html says it)
const UNITE0 = 3;                  // the units 3, 4, 5 (0 uAO, 1 uNoise, 2 uRefl are the place's)
const BANDE = 256;                 // rows of a band
const ENVOI_LONG_MS = 2.5;         // a whole card that took longer: the next ones go by bands
const FONDU_MS = 600;              // the appearance of a wave (uScV.w, the part still hidden, 1 to 0)
const LENTEUR_MS = 2000;           // late for this long, at a lowered scale: the scans go out
const EN_VOL = 2, EN_ATTENTE = 6;  // downloads at once; images decoded and waiting to be sent
const MEMOIRE = { 1024: 300e6, 512: 75e6 };   // measured on the RTX 4050 (nvidia-smi), declared apart from memoireOctets (N10 stays as it was)
const OPTIONS_BITMAP = { premultiplyAlpha: "none", colorSpaceConversion: "none" };

// What a room needs (layers over 8 m2, by m2), the layer of its floor, the layer of a KIND of wall: plan-textures.json of the scans, the plan of 3 November.
// The manifest does not carry them yet: a plan that changes changes this table (opts.plan gives another).
export const PLAN = {
  besoin: { passage: [1, 2, 0, 3], hall: [2, 0, 3, 1], vestibule: [5, 1, 2, 0, 3], aether: [5, 4, 3], cour: [6, 2, 5, 7, 1], galerie: [7, 3, 8, 2, 5], photographie: [13, 3, 12, 5, 2],
    mondes: [2, 11, 3], jeux: [9, 3, 14], ecriture: [9, 10, 1], jardin: [7, 15, 2] },
  sols: { passage: 0, hall: 0, vestibule: 0, aether: 4, cour: 6, galerie: 8, photographie: 12, mondes: 11, jeux: 14, ecriture: 10, jardin: 15 },
  kinds: { 1: 2, 2: 3, 9: 5, 10: 7, 11: 1, 12: 13 },
  kindsDeSalle: { jeux: { 1: 9 }, ecriture: { 1: 9 } },
  entree: "passage",
};

/** The waves, as lists of layers: the layers the arrival room needs, then those of its neighbours by the doors, then all the others. Pure. */
export function ordreDesVagues(arrivee, voisines, besoin, n) {
  const vu = new Set(), vagues = [];
  const prendre = salles => {
    const v = [];
    for (const s of salles) for (const c of besoin[s] || []) if (c < n && !vu.has(c)) { vu.add(c); v.push(c); }
    if (v.length) vagues.push(v);
  };
  prendre([arrivee]);
  const proches = [];
  for (const s of (typeof voisines === "function" && voisines(arrivee)) || []) if (s !== arrivee && !proches.includes(s)) proches.push(s);
  prendre(proches);
  const reste = [];
  for (let c = 0; c < n; c++) if (!vu.has(c)) { vu.add(c); reste.push(c); }
  if (reste.length) vagues.push(reste);
  return vagues;
}

/** True when the QA turns the scans off (?scans=0, on 127.0.0.1 only). Pure. */
export function scansCoupes(local, recherche) { return !!local && /[?&]scans=0(?:&|$)/.test(recherche || ""); }
/** True when the QA puts the slope limit of the plasters out (?fx=-defauts, or ?fx=-tout without «defauts»; 127.0.0.1 only; the same grammar as the visual plan's ?fx=). Pure. */
export function defautsCoupes(local, recherche) {
  const m = !!local && /[?&]fx=([^&#]*)/.exec(recherche || "");
  if (!m) return false;
  let t = m[1]; try { t = decodeURIComponent(t); } catch { /* a bad escape: the text as it is */ }
  const l = t.split(/[,\s]+/).filter(Boolean);
  return l.includes("-defauts") || (l.includes("-tout") && !l.includes("defauts"));
}

export function creerScans(gl, opts = {}) {
  const O = opts || {};
  const palier = (O.palier | 0) >= 2 ? 2 : 1;
  const v = O.v || "20261103-r1";
  const maintenantF = O.now || (() => performance.now());
  const fetchF = O.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  const bitmapF = O.createImageBitmap || (typeof createImageBitmap === "function" ? createImageBitmap.bind(globalThis) : null);
  const nav = typeof navigator === "object" && navigator ? navigator : {};
  const memoireAppareil = O.deviceMemory !== undefined ? Number(O.deviceMemory) : Number(nav.deviceMemory) || 8;
  const donneesEco = O.saveData !== undefined ? !!O.saveData : !!(nav.connection && nav.connection.saveData);
  const plan = O.plan || PLAN;
  const T2DA = gl.TEXTURE_2D_ARRAY;
  const CTX = typeof console === "object" && console ? console : null;

  // ----- the state -----
  let etat = "demarre", raison = null, message = null;        // etat: demarre, manifeste, alloue, charge, complet, desactive
  let taille = 0, n = 0, niveaux = 0, manifeste = null, base = null;
  let arrivee = O.salle || plan.entree, aniso = 0, formats = [null, null, null], formatsEnvoi = [null, null, null];
  const tex = [null, null, null];
  const lumiere = new Int8Array(32);                          // 1: the layer is lit (its three cards sent, its mipmaps made)
  const K = new Int32Array(16), kindsBuf = new Int32Array(16);
  let couches = [], vagues = [], taches = [], vagueCourante = 0, vagueFinie = false;
  let curseurTelech = 0, curseurEnvoi = 0, enVol = 0, enAttente = 0, sansEntier = 0;
  let octetsTelecharges = 0, octetsEnvoyes = 0, scansOctets = 0, bandes = 0, nEnvois = 0;
  let envoiMaxMs = 0, envoiDernierMs = 0, dernierEnvoiFin = -1e9, decodeMaxMs = 0, decodeTotalMs = 0, decodes = 0, erreursGL = 0;
  const envois = [], erreurs = [];
  // The numbers a frame writes live in a typed array: a variable of a closure holding a double allocates one each time it is written.
  const W = new Float32Array(16), T0 = new Float64Array(32);   // per layer: the part still hidden (1 to 0 in FONDU_MS) and the moment it lit
  let P = null, progsV = null, vEtat = 0, extPar = null;      // the arrays of numbers; the variants' programs; 0 not started, 1 compiling, 2 linked, -1 none or failed
  const poses = new WeakSet();                                 // the programs that already have their arrays of numbers
  const D = new Float64Array(4);   // 0 partCachee (the part of a wave still hidden, 1 to 0), 1 debutFondu, 2 dernierTick, 3 lent (ms late at a lowered scale)
  const CHRONO = new Float64Array(3);   // when the loader was made, when the first card was sent, when the last layer was lit (the clock of the page, ms)
  const PHASE = new Float64Array(4);   // the longest time, in ms, of the allocation, a send, the mipmaps of a wave, the pumping of the downloads (for the QA)
  let nTicks = 0, chauffe = 0;
  const TEXEL = new Uint8Array(4);
  let allume = false, coupe = false;
  let ecouteurPerte = null, controle = null, annule = false, cacheP = null;   // cacheP: the cache of the images, opened once
  const unpackAvant = { flipY: false, premultiplier: false };

  const dire = (niveau, texte) => { try { CTX && CTX[niveau] && CTX[niveau](`[musee] scans: ${texte}`); } catch {} };
  const noter = texte => { if (erreurs.length < 12) erreurs.push(String(texte).slice(0, 300)); };

  /** Out for good: the museum of today stays. `bruit` is true for a failure (a warning, once), false for a plain decision (an info line, once). */
  function desactiver(r, m, bruit) {
    if (etat === "desactive") return;
    const perdu = r === "perdue";
    etat = "desactive"; raison = r; message = m ? String(m).slice(0, 300) : null; allume = false; coupe = true;
    lumiere.fill(0); K.fill(-1);
    try { controle && controle.abort(); } catch {}
    for (const t of taches) { if (t.bitmap) { try { t.bitmap.close(); } catch {} t.bitmap = null; } }
    taches = []; couches = []; vagues = [];
    if (!perdu) for (let i = 0; i < 3; i++) { if (tex[i]) { try { gl.deleteTexture(tex[i]); } catch {} } }
    for (let i = 0; i < 3; i++) tex[i] = null;
    if (progsV) { for (const k of ["solide", "sol"]) { try { progsV[k] && progsV[k].p && gl.deleteProgram(progsV[k].p); } catch {} } progsV = null; }
    vEtat = -1; W.fill(0);
    if (ecouteurPerte && gl.canvas && gl.canvas.removeEventListener) { try { gl.canvas.removeEventListener("webglcontextlost", ecouteurPerte); } catch {} }
    ecouteurPerte = null;
    if (r !== "detruit" && r !== "perdue") dire(bruit ? "warn" : "info", `${r}${m ? " : " + String(m).slice(0, 200) : ""}; the museum of today stays.`);
  }

  // ----- what stops us before anything is asked -----
  const api = {
    tick, poser, programmes, etat: lire, prete: c => c >= 0 && c < 32 && lumiere[c] === 1,
    tableaux: () => ({ albedo: tex[0], normale: tex[1], orm: tex[2], taille, niveaux, couches: n, formats: formats.slice() }),
    detruire: () => desactiver("detruit"),
    get allume() { return allume; },
    get partCachee() { return D[0]; },
  };
  const sansDefauts = defautsCoupes(O.local, O.recherche);   // ?fx=-defauts: the same program, the limit put out (the «before» of the lot)
  if (scansCoupes(O.local, O.recherche)) { desactiver("coupe", "?scans=0", false); return api; }
  if (typeof gl.texStorage3D !== "function" || typeof gl.texSubImage3D !== "function" || !T2DA) { desactiver("webgl2", "no texture arrays", false); return api; }
  if (!fetchF || !bitmapF) { desactiver("navigateur", "no fetch or createImageBitmap", false); return api; }
  if (donneesEco) { desactiver("saveData", "the visitor asked for less data", false); return api; }
  let aParallele = false;
  try { extPar = gl.getExtension("KHR_parallel_shader_compile"); aParallele = !!extPar; } catch {}
  if (!aParallele && O.sansExtension !== "lier") { desactiver("extension", "KHR_parallel_shader_compile is missing (Firefox): no scans here", false); return api; }
  try {
    controle = typeof AbortController === "function" ? new AbortController() : null;
    if (gl.canvas && gl.canvas.addEventListener) {
      ecouteurPerte = () => desactiver("perdue", "context lost", false);
      gl.canvas.addEventListener("webglcontextlost", ecouteurPerte);
    }
  } catch {}
  CHRONO[0] = maintenantF();
  demarrer();
  return api;

  // ----- the network -----
  // The images carry their fingerprint in their name: the Cache API keeps them (one cache, NOM_CACHE) until the manifest stops naming them. The manifest does not
  // carry one (its address is the code's token): it is asked with cache: "no-cache", so the browser revalidates it (a few KB) whatever the token says.
  function ouvrirCache() {
    if (!cacheP) cacheP = (async () => { try { return O.caches !== undefined ? O.caches : (typeof caches === "object" && caches ? await caches.open(NOM_CACHE) : null); } catch { return null; } })();
    return cacheP;
  }
  /** Gives the bytes. `info` (when given) learns where they came from: info.duCache. `manifeste` true: no Cache API, revalidated by the HTTP cache. */
  async function obtenir(url, manifeste = false, info = null) {
    const cache = manifeste ? null : await ouvrirCache();
    if (cache) { try { const trouve = await cache.match(url); if (trouve) { const octets = await trouve.arrayBuffer(); if (info) info.duCache = true; return octets; } } catch {} }
    for (let essai = 0; ; essai++) {
      try {
        const init = {}; if (controle) init.signal = controle.signal; if (manifeste) init.cache = "no-cache";
        const r = await fetchF(url, init);
        if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.http = r.status; throw e; }
        if (cache) { try { const copie = r.clone(); Promise.resolve(cache.put(url, copie)).catch(() => {}); } catch {} }
        return await r.arrayBuffer();
      } catch (e) { if (e.http || annule || coupe || essai >= 1) throw e; }
    }
  }
  /** Deletes from the cache every entry the manifest no longer names (both sizes are kept: a visitor may come back on a phone or a desktop). Silent, never fatal. */
  async function purger(m) {
    const cache = await ouvrirCache();
    if (!cache || typeof cache.keys !== "function") return 0;
    const gardees = new Set();
    for (const c of m.couches) for (const taillePropre in (c.fichiers || {})) for (const k of CARTES) { const f = c.fichiers[taillePropre][k]; if (f && f.chemin) gardees.add(new URL(f.chemin, base).href); }
    if (!gardees.size) return 0;   // a manifest that names nothing is not a reason to empty the cache
    let supprimees = 0;
    for (const requete of await cache.keys()) {
      const adresse = typeof requete === "string" ? requete : requete && requete.url;
      if (adresse && !gardees.has(adresse)) { try { if (await cache.delete(requete)) supprimees++; } catch {} }
    }
    return supprimees;
  }

  async function demarrer() {
    try {
      const adresse = new URL(O.manifeste || `../../textures/manifeste.json?v=${v}`, O.base || (typeof import.meta === "object" ? import.meta.url : "http://localhost/js/musee/scans.js"));
      base = adresse;
      let m;
      try { m = JSON.parse(new TextDecoder().decode(await obtenir(adresse.href, true))); } catch (e) { if (coupe) return; return desactiver(e && e.http ? "manifeste" : "reseau", `manifest: ${e && e.message}`, true); }
      if (coupe) return;
      if (!m || !Array.isArray(m.couches) || !m.tailles) return desactiver("manifeste", "unreadable manifest", true);
      if (m.actif === false) return desactiver("coupe", "manifest says actif: false", false);
      let t = Number(m.tailles[String(palier)]);
      if (palier === 2 && memoireAppareil < 8 && m.tailles["1"]) t = Number(m.tailles["1"]);
      if (!(t >= BANDE) || (t & (t - 1))) return desactiver("manifeste", `size ${t}`, true);
      n = 0; for (const c of m.couches) n = Math.max(n, (c.couche | 0) + 1);
      if (!n || n > 32) return desactiver("manifeste", `${n} layers`, true);
      manifeste = m; taille = t; niveaux = Math.floor(Math.log2(t)) + 1;
      P = parametres(m, taille >= 1024 ? 2 : 1);
      if (!O.voisines) { try { const bat = await import("./batiment.js?v=20261103-r1"); const g = bat.GRAPHE; O.voisines = id => [...new Set(((g && g.voisins && g.voisins[id]) || []).map(x => x.vers))]; } catch {} }
      if (coupe) return;
      etat = "manifeste";
      purger(m).catch(() => {});   // the stale entries of an older set of images; the loading does not wait for it
    } catch (e) { desactiver("exception", e && e.message, true); }
  }

  // ----- the queue: waves, layers, cards -----
  function construireFile() {
    const parId = new Map(manifeste.couches.map(c => [c.couche | 0, c]));
    vagues = []; couches = new Array(n).fill(null); taches = [];
    for (const liste of ordreDesVagues(arrivee, O.voisines, plan.besoin, n)) {
      const v = [];
      for (const c of liste) {
        const entree = parId.get(c), fichiers = entree && entree.fichiers && entree.fichiers[String(taille)];
        const L = { couche: c, id: entree ? entree.id : null, vague: vagues.length, taches: [], envoyees: 0, echec: false, ok: !!fichiers && CARTES.every(k => fichiers[k] && fichiers[k].chemin) };
        couches[c] = L;
        if (L.ok) {
          for (let k = 0; k < 3; k++) {
            const f = fichiers[CARTES[k]];
            const t = { couche: c, carte: k, url: new URL(f.chemin, base).href, octets: f.octets | 0, etat: 0, bitmap: null, bande: 0 };
            L.taches.push(t); taches.push(t);
          }
        } else { L.echec = true; noter(`layer ${c}: no files for ${taille}`); }
        v.push(L);
      }
      vagues.push(v);
    }
    vagueCourante = 0; vagueFinie = false; curseurTelech = 0; curseurEnvoi = 0;
  }

  function pomper() {
    while (!coupe && enVol < EN_VOL && curseurTelech < taches.length && enAttente < EN_ATTENTE) {
      const t = taches[curseurTelech++];
      if (couches[t.couche].echec) { t.etat = -1; continue; }
      enVol++; enAttente++; telecharger(t);
    }
  }
  async function telecharger(t) {
    let tenu = true;
    const info = { duCache: false };
    try {
      const buf = await obtenir(t.url, false, info);
      if (coupe) return;
      const d0 = maintenantF();
      const bm = await bitmapF(new Blob([buf], { type: "image/webp" }), OPTIONS_BITMAP);
      const d = maintenantF() - d0;
      if (coupe) { try { bm.close(); } catch {} return; }
      if (bm.width !== taille || bm.height !== taille) { try { bm.close(); } catch {} throw Object.assign(new Error(`${bm.width}x${bm.height}, not ${taille}`), { image: true }); }
      if (couches[t.couche].echec) { try { bm.close(); } catch {} t.etat = -1; return; }   // a card of this layer failed meanwhile
      decodes++; decodeTotalMs += d; if (d > decodeMaxMs) decodeMaxMs = d;
      octetsTelecharges += buf.byteLength || t.octets;
      t.bitmap = bm; t.etat = 2; tenu = false;
    } catch (e) {
      if (coupe) return;
      if (e && (e.http || e.image || (e.name === "EncodingError") || (e.name === "InvalidStateError"))) {
        if (info.duCache) { try { const c = await ouvrirCache(); c && await c.delete(t.url); } catch {} }   // an entry that does not decode is not kept: the next visit fetches it again
        couchePerdue(t.couche, `${CARTES[t.carte]}: ${e.message || e.name}`); t.etat = -1; }
      else return desactiver("reseau", `fetch refused twice: ${e && e.message}`, true);
    } finally { enVol--; if (tenu) enAttente--; if (!coupe) pomper(); }
  }
  function couchePerdue(c, pourquoi) {
    const L = couches[c]; if (!L || L.echec) return;
    L.echec = true; noter(`layer ${c} stays procedural: ${pourquoi}`);
    for (const t of L.taches) if (t.bitmap) { try { t.bitmap.close(); } catch {} t.bitmap = null; enAttente--; t.etat = -1; }
  }

  // ----- the card sent to the GPU -----
  function allouer() {
    // What an earlier call of the page left unread is not ours.
    for (let i = 0; i < 8 && gl.getError() !== 0; i++);
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    aniso = ext ? Math.max(1, Number(gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1) : 0;
    const essais = [[gl.SRGB8_ALPHA8], [gl.RG8, gl.RGBA8], [gl.RG8, gl.RGBA8]];
    for (let k = 0; k < 3; k++) {
      let fait = false;
      for (const interne of essais[k]) {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + UNITE0 + k); gl.bindTexture(T2DA, t);
        gl.texStorage3D(T2DA, niveaux, interne, taille, taille, n);
        const e = gl.getError();
        if (e) { erreursGL++; try { gl.deleteTexture(t); } catch {} noter(`texStorage3D ${CARTES[k]} ${interne}: error ${e}`); if (e === gl.OUT_OF_MEMORY) { gl.activeTexture(gl.TEXTURE0); return false; } continue; }
        gl.texParameteri(T2DA, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T2DA, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(T2DA, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T2DA, gl.TEXTURE_WRAP_T, gl.REPEAT);
        if (ext && aniso > 1) gl.texParameterf(T2DA, ext.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
        tex[k] = t; formats[k] = interne === gl.SRGB8_ALPHA8 ? "SRGB8_ALPHA8" : interne === gl.RG8 ? "RG8" : "RGBA8";
        formatsEnvoi[k] = interne === gl.RG8 ? gl.RG : gl.RGBA;
        fait = true; break;
      }
      if (!fait) { gl.activeTexture(gl.TEXTURE0); return false; }
    }
    gl.activeTexture(gl.TEXTURE0);
    scansOctets = Math.round((MEMOIRE[taille] || MEMOIRE[1024] * (taille / 1024) ** 2) * n / 16);
    try { unpackAvant.flipY = !!gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL); unpackAvant.premultiplier = !!gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL); } catch {}
    return true;
  }

  /** The driver makes the whole array (up to 170 MB) at the first write into it, and the picture waits for it: one texel into each array, one array a frame,
   *  before the first image of a wave arrives, so that the wait falls where nothing else is asked (the entry card, the first frames after it). */
  function prechauffer(k) {
    gl.activeTexture(gl.TEXTURE0 + UNITE0 + k); gl.bindTexture(T2DA, tex[k]);
    gl.texSubImage3D(T2DA, 0, 0, 0, n - 1, 1, 1, 1, formatsEnvoi[k], gl.UNSIGNED_BYTE, TEXEL);
    gl.activeTexture(gl.TEXTURE0);
  }

  function envoyer(maintenant, intervalle, moyenne) {
    while (curseurEnvoi < taches.length && taches[curseurEnvoi].etat === -1) curseurEnvoi++;
    if (curseurEnvoi >= taches.length) return false;
    const t = taches[curseurEnvoi];
    if (t.etat !== 2) return false;
    if (maintenant - dernierEnvoiFin < 2 * envoiDernierMs) return false;
    const k = t.carte, entier = t.bande === 0 && sansEntier <= 0 && intervalle <= 1.5 * moyenne;
    const par = !entier;
    gl.activeTexture(gl.TEXTURE0 + UNITE0 + k); gl.bindTexture(T2DA, tex[k]);
    if (unpackAvant.flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (unpackAvant.premultiplier) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const t0 = maintenantF();
    let fini = true;
    if (!par) gl.texSubImage3D(T2DA, 0, 0, 0, t.couche, taille, taille, 1, formatsEnvoi[k], gl.UNSIGNED_BYTE, t.bitmap);
    else {
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, taille); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, t.bande * BANDE);
      gl.texSubImage3D(T2DA, 0, 0, t.bande * BANDE, t.couche, taille, BANDE, 1, formatsEnvoi[k], gl.UNSIGNED_BYTE, t.bitmap);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      t.bande++; bandes++; fini = t.bande * BANDE >= taille;
    }
    const ms = maintenantF() - t0;
    if (unpackAvant.flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (unpackAvant.premultiplier) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
    envoiDernierMs = ms; dernierEnvoiFin = maintenant + ms; nEnvois++;
    if (ms > envoiMaxMs) envoiMaxMs = ms;
    if (ms > PHASE[1]) PHASE[1] = ms;
    if (!CHRONO[1]) CHRONO[1] = maintenant;
    if (!par && ms > ENVOI_LONG_MS) sansEntier = 8; else if (sansEntier > 0 && fini) sansEntier--;
    if (envois.length < 160) envois.push({ couche: t.couche, carte: CARTES[t.carte], ms: Math.round(ms * 100) / 100, bande: par ? t.bande : null, vague: couches[t.couche].vague + 1 });
    if (fini) {
      try { t.bitmap.close(); } catch {} t.bitmap = null; t.etat = 3; enAttente--;
      octetsEnvoyes += taille * taille * (formatsEnvoi[k] === gl.RG ? 2 : 4);
      couches[t.couche].envoyees++; curseurEnvoi++; pomper();
    }
    return true;
  }

  function vagueTerminee() {
    for (const L of vagues[vagueCourante]) if (!L.echec && L.envoyees < 3) return false;
    return true;
  }

  /** The three mipmaps of a wave, then its layers are lit (a layer that lost an image is not). */
  function finirVague(maintenant) {
    for (let k = 0; k < 3; k++) { gl.activeTexture(gl.TEXTURE0 + UNITE0 + k); gl.bindTexture(T2DA, tex[k]); gl.generateMipmap(T2DA); }
    gl.activeTexture(gl.TEXTURE0);
    const e = gl.getError();
    if (e) { erreursGL++; return desactiver("gl", `GL error ${e} while sending the wave ${vagueCourante + 1}`, true); }
    let allumees = 0;
    for (const L of vagues[vagueCourante]) if (!L.echec && L.envoyees === 3) { lumiere[L.couche] = 1; allumees++; }
    if (allumees) {
      allume = true; D[0] = 1; D[1] = maintenant;
      for (const L of vagues[vagueCourante]) if (!L.echec && L.envoyees === 3 && L.couche < 16) { W[L.couche] = 1; T0[L.couche] = maintenant; }
    }
    vagueCourante++;
    if (vagueCourante >= vagues.length) {
      etat = "complet"; CHRONO[2] = maintenant;
      for (const t of taches) { if (t.bitmap) { try { t.bitmap.close(); } catch {} } }
      taches = []; // the layers keep their state: etat() says which are lit and which stayed procedural
    } else etat = "charge";
  }

  // ----- once per frame -----
  function tick(maintenant, salle, echelle, moyenne) {
    if (coupe) return;
    nTicks++;
    const ecart = D[2] ? Math.min(100, maintenant - D[2]) : 0;
    const intervalle = ecart || 0;
    D[2] = maintenant;
    // The guard of speed: late at a lowered scale means the scans cost the whole museum its sharpness; a museum sharp without them is better.
    if (echelle <= 0.8 && moyenne > 22) { D[3] += ecart; if (D[3] > LENTEUR_MS) return desactiver("lenteur", `${moyenne.toFixed(1)} ms a frame at the scale ${echelle}`, false); }
    else if (D[3] > 0) D[3] = Math.max(0, D[3] - ecart);
    if (D[0] > 0) { D[0] = Math.max(0, 1 - (maintenant - D[1]) / FONDU_MS); for (let c = 0; c < 16; c++) if (W[c] > 0) W[c] = Math.max(0, 1 - (maintenant - T0[c]) / FONDU_MS); }
    if (vEtat === 1) sonder(false);
    if (etat === "complet") return;
    try {
      if (etat === "manifeste") {
        if (gl.isContextLost && gl.isContextLost()) return desactiver("perdue", "context lost", false);
        if (salle) arrivee = salle;
        const a0 = maintenantF();
        construireFile();
        if (!allouer()) return desactiver("format", `the arrays could not be allocated (${erreurs[erreurs.length - 1] || "?"})`, true);
        etat = "charge"; PHASE[0] = maintenantF() - a0; pomper(); return;
      }
      if (etat !== "charge") return;
      if (gl.isContextLost && gl.isContextLost()) return desactiver("perdue", "context lost", false);
      if (vEtat === 0) { lancerVariantes(); return; }
      if (chauffe < 3 && O.chauffe !== false) { const c0 = maintenantF(); prechauffer(chauffe++); const dc = maintenantF() - c0; if (dc > PHASE[0]) PHASE[0] = dc; pomper(); return; }
      if (vagueFinie) { vagueFinie = false; const m0 = maintenantF(); finirVague(maintenant); const dm = maintenantF() - m0; if (dm > PHASE[2]) PHASE[2] = dm; return; }
      const p0 = maintenantF();
      pomper();
      const dp = maintenantF() - p0; if (dp > PHASE[3]) PHASE[3] = dp;
      if (vagueTerminee()) { vagueFinie = true; return; }   // the mipmaps come on the next frame: one thing at a time
      const moy = moyenne > 0 ? moyenne : 16.7;
      envoyer(maintenant, intervalle || moy, moy);
      if (vagueTerminee()) vagueFinie = true;
    } catch (e) { desactiver("exception", e && e.message, true); }
  }

  // ----- the variants of the shaders -----
  function lancerVariantes() {
    vEtat = -1;
    const S = O.shaders, comp = O.compiler;
    if (!S || !comp) return;
    let v;
    try { v = variantes(S.solide.fs, S.sol.fs); } catch (e) { return desactiver("ancre", e && e.message, true); }
    progsV = { solide: comp(S.solide.vs, v.solide, "solide-scans"), sol: comp(S.sol.vs, v.sol, "sol-scans") };
    vEtat = 1;
    if (!extPar) sonder(true);   // no parallel compile (Firefox): linked here, at once
  }
  function sonder(force) {
    if (!force && !(extPar && gl.getProgramParameter(progsV.solide.p, extPar.COMPLETION_STATUS_KHR) && gl.getProgramParameter(progsV.sol.p, extPar.COMPLETION_STATUS_KHR))) return;
    for (const k of ["solide", "sol"]) {
      try { progsV[k].finish(); }
      catch (e) { try { O.surEchec && O.surEchec(e.nuanceurs || [{ programme: k + "-scans", etage: "link", log: String(e && e.message) }]); } catch {} return desactiver("variante", e && e.message, true); }
    }
    vEtat = 2;
  }
  /** The linked variants when they may be drawn (linked, and one layer at least is lit); null otherwise. The same object every time. */
  function programmes() { return vEtat === 2 && allume && !coupe ? progsV : null; }

  // ----- before the drawing of a room: what the program declares gets its value -----
  function poser(prog, salle, miroir) {
    const u = prog && prog.u;
    if (!u) return;
    if (!tex[0]) {   // nothing loaded, or gone (a late machine, a refused image): what the program declares says «off», whatever it held before
      if (u.uScV) gl.uniform4f(u.uScV, 0, 1, 0, 0);
      if (u.uScK) gl.uniform1iv(u.uScK, K.fill(-1));
      if (u.uScSol) gl.uniform1i(u.uScSol, -1);
      if (u.uScW) gl.uniform1fv(u.uScW, W.fill(0));
      return;
    }
    if (P && !poses.has(prog)) {
      poses.add(prog);
      if (u.uScM) gl.uniform4fv(u.uScM, P.M);
      if (u.uScC) gl.uniform4fv(u.uScC, P.C);
      if (u.uScR) gl.uniform4fv(u.uScR, P.R);
      if (u.uScD) gl.uniform4fv(u.uScD, P.D);
      if (u.uScT) gl.uniform4fv(u.uScT, P.T);
      if (u.uScF) gl.uniform1f(u.uScF, sansDefauts ? 1 : 0);
    }
    if (u.uScW) gl.uniform1fv(u.uScW, W);
    const sol = plan.sols[salle] !== undefined && lumiere[plan.sols[salle]] === 1 ? plan.sols[salle] : -1;
    if (u.uScA) { gl.activeTexture(gl.TEXTURE0 + UNITE0); gl.bindTexture(T2DA, tex[0]); gl.uniform1i(u.uScA, UNITE0); }
    if (u.uScN) { gl.activeTexture(gl.TEXTURE0 + UNITE0 + 1); gl.bindTexture(T2DA, tex[1]); gl.uniform1i(u.uScN, UNITE0 + 1); }
    if (u.uScO) { gl.activeTexture(gl.TEXTURE0 + UNITE0 + 2); gl.bindTexture(T2DA, tex[2]); gl.uniform1i(u.uScO, UNITE0 + 2); }
    gl.activeTexture(gl.TEXTURE0);
    if (u.uScV) gl.uniform4f(u.uScV, allume ? 1 : 0, miroir ? 2 : 1, taille, D[0]);
    if (u.uScK) {
      kindsBuf.fill(-1);
      const defaut = plan.kinds, propres = plan.kindsDeSalle[salle];
      for (const kk in defaut) { const c = propres && propres[kk] !== undefined ? propres[kk] : defaut[kk]; if (lumiere[c] === 1) kindsBuf[kk | 0] = c; }
      gl.uniform1iv(u.uScK, kindsBuf);
    }
    if (u.uScSol) gl.uniform1i(u.uScSol, sol);
  }

  function lire() {
    const liste = [];
    for (let c = 0; c < n; c++) {
      const L = couches[c];
      liste.push({ couche: c, id: L ? L.id : (manifeste && manifeste.couches.find(x => (x.couche | 0) === c) || {}).id || null, vague: L ? L.vague + 1 : null, prete: lumiere[c] === 1, echec: !!(L && L.echec) });
    }
    return {
      etat, raison, message, palier, taille, couchesTotal: n, allume, allumees: liste.filter(c => c.prete).map(c => c.couche), couches: liste,
      vague: vagueCourante + (etat === "complet" ? 0 : 1), vaguesTotal: vagues.length || null, arrivee, ordre: vagues.length ? vagues.map(v => v.map(L => L.couche)) : null,
      octetsTelecharges, octetsEnvoyes, scansOctets: tex[0] ? scansOctets : 0, formats: formats.slice(), aniso,
      envois: nEnvois, bandes, envoiMaxMs: Math.round(envoiMaxMs * 100) / 100, envoiDernierMs: Math.round(envoiDernierMs * 100) / 100, journalEnvois: envois.slice(),
      decodes, decodeMaxMs: Math.round(decodeMaxMs * 100) / 100, decodeMoyenMs: decodes ? Math.round(decodeTotalMs / decodes * 100) / 100 : 0,
      phasesMaxMs: { allocation: Math.round(PHASE[0] * 100) / 100, envoi: Math.round(PHASE[1] * 100) / 100, mipmaps: Math.round(PHASE[2] * 100) / 100, telechargements: Math.round(PHASE[3] * 100) / 100 },
      chronologie: { creeMs: Math.round(CHRONO[0] * 10) / 10, premierEnvoiMs: Math.round(CHRONO[1] * 10) / 10, completMs: Math.round(CHRONO[2] * 10) / 10 },
      erreursGL, erreurs: erreurs.slice(), partCachee: D[0], variantes: vEtat === 2 ? "liees" : vEtat === 1 ? "en cours" : vEtat === 0 ? "attente" : "aucune", ticks: nTicks, saveData: donneesEco, deviceMemory: memoireAppareil,
    };
  }
}
