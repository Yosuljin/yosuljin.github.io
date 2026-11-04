// rendu-tranche.js — le banc de rendu de la tranche verticale (TRANCHE-VERTICALE.md, lot G1). Un rendu MINIMAL, séparé de rendu-lieu.js :
// il charge un paquet de scène par paquet.js, compile les nuanceurs de nuanceur-pbr.js, dessine les salles demandées avec une caméra
// libre et expose __TRANCHE_QA pour les bancs. Rien ici n'est le rendu du musée : pas de film complet (pas de halo, pas de MSAA), pas de
// lampes qui bougent, pas de marche. Adresse : tranche.html?paquet=<dossier du paquet>&salle=<id,id>&palier=2&cam=x,y,z,yaw,pitch&expo=1
// Autres réglages : lm=3|1|0 (LMMODE), pom=0|1, courbe=0|1 (AgX | ACES), gamma=2.2|2.4.
import * as P from "./paquet.js";
import * as N from "./nuanceur-pbr.js";

const q = new URLSearchParams(location.search);
const canvas = document.querySelector("[data-tranche]");
const barre = document.querySelector("[data-etat]");
const dire = t => { if (barre) barre.textContent = t; };

// Les violations de CSP, comptées depuis le début de la page (T0 : zéro)
const violations = [];
document.addEventListener("securitypolicyviolation", e => violations.push({ directive: e.violatedDirective, bloque: e.blockedURI, source: e.sourceFile, ligne: e.lineNumber }));

// ---------- petites mathématiques (colonne par colonne, comme WebGL) ----------
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const perspective = (fovy, aspect, n, f) => { const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16); m[0] = t / aspect; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; };
// x est, y haut, z sud ; yaw 0 regarde le nord (-z), yaw positif tourne vers l'est
const direction = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const vue = (eye, yaw, pitch) => {
  const f = direction(yaw, pitch);
  let r = [-f[2], 0, f[0]]; const l = Math.hypot(r[0], r[2]) || 1; r = [r[0] / l, 0, r[2] / l];     // f x (0,1,0)
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const m = new Float32Array(16);
  m[0] = r[0]; m[4] = r[1]; m[8] = r[2]; m[12] = -d(r, eye);
  m[1] = u[0]; m[5] = u[1]; m[9] = u[2]; m[13] = -d(u, eye);
  m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2]; m[14] = d(f, eye);
  m[15] = 1;
  return m;
};

// ---------- l'état du banc ----------
const reglage = {
  palier: Number(q.get("palier")) || 2, expo: Number(q.get("expo")) || 1, courbe: q.get("courbe") === "1" ? 1 : 0, gamma: Number(q.get("gamma")) || 2.4, lmk: q.has("lmk") ? Number(q.get("lmk")) : Math.sqrt(3), lampes: q.has("lampes") ? Number(q.get("lampes")) : 1,
  lm: q.has("lm") ? Number(q.get("lm")) : null, pom: q.has("pom") ? Number(q.get("pom")) : null, fov: Number(q.get("fov")) || 70, echelle: Number(q.get("echelle")) || 1,
};
const cam = { x: 2, y: 1.5, z: 3.6, yaw: 0, pitch: 0 };
if (q.get("cam")) { const c = q.get("cam").split(",").map(Number); [cam.x, cam.y, cam.z, cam.yaw, cam.pitch] = c; }
const S = { gl: null, programmes: [], film: null, compteur: P.nouveauCompteur(), cache: null, defauts: null, salles: new Map(), manifeste: null, erreurs: [], appels: 0, triangles: 0, cibles: null, noir: null, dernierDessin: 0 };

const erreur = (quoi, e) => { S.erreurs.push(`${quoi} : ${e && e.message ? e.message : e}`); console.error(quoi, e); dire(`erreur : ${quoi}`); };

function creerContexte() {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL2 absent");
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("EXT_color_buffer_float absent");
  gl.getExtension("OES_texture_float_linear");
  gl.getExtension("KHR_parallel_shader_compile");
  return gl;
}

// 1x1 de secours pour les cartes qu'une matière n'a pas : le nuanceur n'a qu'un chemin
function petite(gl, rgba, interne = gl.RGBA8) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, interne, 1, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return t;
}

const VS_PLEIN = `#version 300 es
out vec2 vUV;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

function variantes() {
  const v = {}; if (reglage.lm !== null) v.LMMODE = reglage.lm; if (reglage.pom !== null) v.POM = reglage.pom; return v;
}

// Les programmes du banc : les trois de la surface (palier demandé, avec et sans instances, palier 1) et les deux films.
function listeProgrammes() {
  const v = variantes();
  return [
    { nom: `surface palier ${reglage.palier}`, vs: N.VS_SURFACE(reglage.palier, v), fs: N.FS_SURFACE(reglage.palier, v), role: "surface" },
    { nom: `surface palier ${reglage.palier} + instances`, vs: N.VS_SURFACE(reglage.palier, { ...v, INSTANCE: 1 }), fs: N.FS_SURFACE(reglage.palier, { ...v, INSTANCE: 1 }), role: "inst" },
    { nom: "surface palier 1", vs: N.VS_SURFACE(1), fs: N.FS_SURFACE(1), role: "p1" },
    { nom: "film AgX", vs: VS_PLEIN, fs: N.FILM_FS(0, reglage.gamma), role: "film0" },
    { nom: "film ACES", vs: VS_PLEIN, fs: N.FILM_FS(1), role: "film1" },
  ];
}

/** T1 : tous les programmes, un par un (une erreur n'en cache pas une autre), avec le temps et le journal de chacun. */
async function compiler(liste) {
  const gl = S.gl, t0 = performance.now();
  const progs = liste.map(d => ({ d, prog: N.compilerProgramme(gl, d.vs, d.fs) }));
  const ext = gl.getExtension("KHR_parallel_shader_compile");
  const sortie = [];
  await new Promise(r => setTimeout(r, 0));
  for (const { d, prog } of progs) {
    const t1 = performance.now();
    try { await N.attendreProgrammes(gl, [prog]); sortie.push({ nom: d.nom, role: d.role, ok: true, journal: prog.journal, attente_ms: performance.now() - t1, prog }); }
    catch (e) { sortie.push({ nom: d.nom, role: d.role, ok: false, erreur: String(e.message || e).slice(0, 2000), journal: prog.journal, attente_ms: performance.now() - t1 }); }
  }
  const lies_ms = performance.now() - t0;
  // ANGLE (Direct3D 11) ne traduit et ne compile le HLSL qu'au premier dessin : le lien seul sous-estime le coût. Un premier dessin de trois sommets
  // dans une cible de 4 x 4, lu en retour, force la compilation et la chiffre.
  const cible = petiteCible(gl); gl.getError();
  for (const r of sortie) if (r.ok) {
    const t2 = performance.now();
    gl.bindFramebuffer(gl.FRAMEBUFFER, cible.fbo); gl.viewport(0, 0, 4, 4); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(r.prog.p); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
    r.premier_dessin_ms = performance.now() - t2; r.gl_erreur = gl.getError();
  }
  return { total_ms: performance.now() - t0, lies_ms, parallele: !!ext, programmes: sortie };
}
function petiteCible(gl) {
  if (S.petite) return S.petite;
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, 4);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindTexture(gl.TEXTURE_2D, null);          // pas lue en même temps qu'écrite (une boucle de rétroaction ferait échouer le dessin)
  return (S.petite = { tex, fbo });
}

// ---------- le dessin ----------
function cibles(w, h) {
  const gl = S.gl;
  if (S.cibles && S.cibles.w === w && S.cibles.h === h) return S.cibles;
  if (S.cibles) { gl.deleteFramebuffer(S.cibles.fbo); gl.deleteTexture(S.cibles.tex); gl.deleteRenderbuffer(S.cibles.prof); }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const prof = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, prof); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, prof);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("cible du film incomplète");
  S.cibles = { w, h, tex, prof, fbo, octets: w * h * 8 + w * h * 4 };
  return S.cibles;
}

function tailleToile() {
  const dpr = Number(q.get("dpr")) || window.devicePixelRatio || 1;
  const w = Math.max(16, Math.round((q.get("w") ? Number(q.get("w")) : canvas.clientWidth) * (q.get("w") ? 1 : dpr) * reglage.echelle));
  const h = Math.max(16, Math.round((q.get("h") ? Number(q.get("h")) : canvas.clientHeight) * (q.get("h") ? 1 : dpr) * reglage.echelle));
  return [w, h];
}

function matriceVP(w, h) { return mul(perspective(reglage.fov * Math.PI / 180, w / h, 0.05, 120), vue([cam.x, cam.y, cam.z], cam.yaw, cam.pitch)); }

function poserFrame(u, vp, salle) {
  const gl = S.gl, j = salle.json;
  gl.uniformMatrix4fv(u.uVP, false, vp);
  gl.uniform3f(u.uEye, cam.x, cam.y, cam.z);
  const air = j.air || { densite: 0, decroissance: 0, teinte: [0, 0, 0] };
  gl.uniform4f(u.uFogA, air.teinte[0], air.teinte[1], air.teinte[2], air.densite || 0);
  gl.uniform2f(u.uFogB, air.decroissance || 0, 0);
  gl.uniform1f(u.uCeil, j.hauteur || 3);
  const us = j.usure || {};
  gl.uniform4f(u.uWear, us.poussiere || 0, us.salissure || 0, us.humidite || 0, us.rayures || 0);
  gl.uniform4f(u.uWearScale, 3, 0.7, 0, 0);
  // Le pont d'exposition de la lumière cuite : la base de Valve (trois plans à 54,74 degrés de la normale) rend, pour une normale plane, 1 / racine(3) de
  // l'éclairement d'une lumière qui vient de face (le produit scalaire de la normale avec chacun des trois vecteurs vaut 1 / racine(3)). Le facteur racine(3) rend la valeur
  // de Blender sur le sol et le plâtre (mesuré, T3). Il se déduit de la base ; il ne se règle pas à l'oeil.
  gl.uniform1f(u.uLM, reglage.lmk);
  gl.uniform3f(u.uAmb, 0.02, 0.02, 0.02);
  // pas de sonde dans ce paquet : un atlas noir de 1 x 1 et une intensité nulle
  const s0 = salle.gpu.sondes[0], bp = s0 && s0.boite_projection ? s0.boite_projection : j.boite;
  gl.uniform3f(u.uBoxMin, bp[0], bp[1], bp[2]);
  gl.uniform3f(u.uBoxMax, bp[3], bp[4], bp[5]);
  const pa = s0 ? s0.position : [(j.boite[0] + j.boite[3]) / 2, 1.5, (j.boite[2] + j.boite[5]) / 2];
  gl.uniform3f(u.uProbeAt, pa[0], pa[1], pa[2]);
  if (s0) {
    gl.uniform4f(u.uProbeInfo, s0.niveaux.length, s0.atlas[0], s0.atlas[1], s0.intensite || 1);
    const r = new Float32Array(24); s0.niveaux.forEach((n, i) => r.set([n.x, n.y, n.w, n.h], 4 * i)); gl.uniform4fv(u.uProbeRect, r);
  } else { gl.uniform4f(u.uProbeInfo, 1, 1, 1, 0); gl.uniform4fv(u.uProbeRect, new Float32Array([0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1])); }
  gl.uniform1i(u.uNL, 0); gl.uniform1f(u.uLsize, 0.04);
  // les lampes cuites ne donnent plus que leur éclat (la lumière diffuse est dans les cartes) : la suspension, la lampe de rayon, la lampe de galerie
  const lam = reglage.lampes ? (j.lampes || []).filter(l => l.statique && l.speculaire && l.type !== "zone").slice(0, 8) : [];
  gl.uniform1i(u.uNS, lam.length);
  if (lam.length) {
    const SP = new Float32Array(32), SC = new Float32Array(32), SD = new Float32Array(32), rad = x => x * Math.PI / 180;
    lam.forEach((l, i) => { const co = l.cone, k = l.intensite, d = l.direction || [0, -1, 0];
      SP.set([l.position[0], l.position[1], l.position[2], l.portee], 4 * i);
      SC.set([l.couleur[0] * k, l.couleur[1] * k, l.couleur[2] * k, co ? Math.cos(rad(co.bord_deg)) : -2], 4 * i);
      SD.set([d[0], d[1], d[2], co ? Math.cos(rad(co.interieur_deg)) : 1], 4 * i); });
    gl.uniform4fv(u.uSP, SP); gl.uniform4fv(u.uSC, SC); gl.uniform4fv(u.uSD, SD);
  }
  gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, s0 ? s0.texture : S.noir);
}

function poserLot(u, lot, salle) {
  const gl = S.gl, m = lot.materiau, q2 = lot.quant;
  gl.uniform3fv(u.uPosScale, q2.pos_echelle); gl.uniform3fv(u.uPosOffset, q2.pos_decalage); gl.uniform4fv(u.uUV0, q2.uv0);
  const t = m.teinte || [1, 1, 1], rg = m.rugosite || { echelle: 1, decalage: 0 };
  gl.uniform4f(u.uMatA, t[0], t[1], t[2], m.normale == null ? 1 : m.normale);
  gl.uniform4f(u.uMatB, rg.echelle, rg.decalage, typeof m.metal === "number" ? m.metal : 0, m.ao == null ? 1 : m.ao);
  const rel = m.relief;
  gl.uniform4f(u.uMatC, rel ? rel.profondeur_m / m.tuile_m : 0, rel ? rel.pas[0] : 4, rel ? rel.pas[1] : 4, rel ? rel.fondu_m[1] : 1);
  const em = m.emission;
  gl.uniform4f(u.uMatD, em ? em.couleur[0] * em.force : 0, em ? em.couleur[1] * em.force : 0, em ? em.couleur[2] * em.force : 0, typeof m.metal === "number" ? 0 : 1);
  const L = lot.textures, D = S.defauts;
  const lier = (unite, tex) => { gl.activeTexture(gl.TEXTURE0 + unite); gl.bindTexture(gl.TEXTURE_2D, tex); };
  lier(0, L.A); lier(1, L.N); lier(2, L.O); lier(3, L.H); lier(4, L.UsureM); lier(5, L.UsureD);
  const page = lot.page ? salle.gpu.pages[lot.page] : null;
  for (let k = 0; k < 3; k++) lier(6 + k, page ? (page.textures[k] || page.textures[0]) : D.noir);
}

function dessiner() {
  const gl = S.gl;
  if (!gl || !S.surface || !S.film) return false;
  const [w, h] = tailleToile();
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = cibles(w, h), vp = matriceVP(w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
  gl.viewport(0, 0, w, h);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); gl.depthMask(true); gl.disable(gl.BLEND);
  gl.clearColor(0.003, 0.003, 0.005, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const sp = S.surface, u = sp.u;
  gl.useProgram(sp.p);
  S.appels = 0; S.triangles = 0;
  let expo = reglage.expo;
  for (const salle of S.salles.values()) {
    poserFrame(u, vp, salle);
    expo *= salle.json.exposition || 1;
    for (const lot of salle.gpu.lots) {
      poserLot(u, lot, salle);
      gl.bindVertexArray(lot.vao);
      gl.drawElements(gl.TRIANGLES, lot.nIndices, lot.typeIndices, lot.decalageIndices);
      S.appels++; S.triangles += lot.nIndices / 3;
    }
  }
  gl.bindVertexArray(null);
  // le film : la scène (flottante) devient l'image
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  const f = reglage.courbe ? S.film1 : S.film0, fu = f.u;
  gl.useProgram(f.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c.tex); gl.uniform1i(fu.uScene, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.noir); gl.uniform1i(fu.uBloom, 1);
  gl.uniform1f(fu.uExpo, expo); gl.uniform1f(fu.uBloomK, 0); gl.uniform1f(fu.uT, 0); gl.uniform1f(fu.uGrain, 0); gl.uniform2f(fu.uRes, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  S.dernierDessin = performance.now();
  return true;
}

// ---------- charger une salle du paquet sur le GPU ----------
async function chargerEtPoser(id) {
  const t0 = performance.now();
  const salle = await P.chargerSalle(S.manifeste, id, { palier: reglage.palier, dejaLa: S.cache.ids() });
  const t1 = performance.now();
  const gpu = P.televerserSalle(S.gl, salle, S.manifeste, { palier: reglage.palier, cache: S.cache, compteur: S.compteur, defauts: S.defauts });
  const e = S.gl.getError();
  if (e !== S.gl.NO_ERROR) S.erreurs.push(`GL ${e} après le téléversement de ${id}`);
  S.salles.set(id, { id, json: salle.json, gpu, images: Object.entries(salle.images).map(([k, im]) => ({ id: k, variante: im.variante, w: im.w, h: im.h, octets: im.octets.length })) });
  return { id, lecture_ms: t1 - t0, televersement_ms: performance.now() - t1 };
}

async function demarrer() {
  const t0 = performance.now();
  S.gl = creerContexte();
  const gl = S.gl;
  S.noir = petite(gl, [0, 0, 0, 255]);
  S.defauts = { blanc: petite(gl, [255, 255, 255, 255]), normale: petite(gl, [128, 128, 255, 255]), orm: petite(gl, [255, 255, 0, 255]), hauteur: petite(gl, [128, 128, 128, 255]), usure: petite(gl, [0, 0, 0, 0]), noir: S.noir };
  S.cache = new P.CacheTextures(gl, S.compteur);
  const comp = await compiler(listeProgrammes());
  S.compilation = comp;
  for (const c of comp.programmes) if (c.ok) {
    const p = c.prog;
    if (c.role === "surface") S.surface = p; if (c.role === "film0") S.film0 = p; if (c.role === "film1") S.film1 = p; if (c.role === "p1") S.p1 = p; if (c.role === "inst") S.inst = p;
  }
  S.film = S.film0;
  if (!S.surface || !S.film0) throw new Error("un programme de base ne compile pas : " + comp.programmes.filter(c => !c.ok).map(c => `${c.nom} : ${c.erreur}`).join(" | ").slice(0, 600));
  // les unités de texture des échantillonneurs, une fois pour toutes
  gl.useProgram(S.surface.p);
  ["uTexA", "uTexN", "uTexO", "uTexH", "uWearM", "uWearD", "uLM0", "uLM1", "uLM2", "uProbe"].forEach((n, i) => gl.uniform1i(S.surface.u[n], i));
  const base = q.get("paquet") || "paquet/v1";
  if (q.get("paquet") !== "aucun") {
    S.manifeste = await P.chargerManifeste(base);
    const ids = (q.get("salle") || S.manifeste.salles[0].id).split(",");
    S.chargement = [];
    for (const id of ids) S.chargement.push(await chargerEtPoser(id));
  }
  S.demarrage_ms = performance.now() - t0;
  dessiner();
  dire(`prêt : ${S.salles.size} salle(s), ${S.appels} appels, ${P.budget(S.compteur).totalMo} Mo`);
  document.documentElement.dataset.pret = "1";
}

// ---------- T0 : la CSP et le décodage des textures sur la vraie carte ----------
const SONDE_FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uT; uniform ivec2 uP; out vec4 o;
void main() { o = texelFetch(uT, uP, 0); }`;

async function t0(opts = {}) {
  const gl = S.gl, base = opts.paquet || q.get("paquet") || "paquet/v1";
  const man = S.manifeste || await P.chargerManifeste(base);
  const sonde = N.compilerProgramme(gl, VS_PLEIN, SONDE_FS); await N.attendreProgrammes(gl, [sonde]);
  const tCible = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tCible); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 1, 1);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tCible, 0);
  const lireTexel = (tex, x, y) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, 1, 1); gl.useProgram(sonde.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(sonde.u.uT, 0); gl.uniform2i(sonde.u.uP, x, y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const o = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, o); return Array.from(o);
  };
  const filtre = opts.filtre || (t => /^sol\.parquet\./.test(t.id));
  const lignes = [];
  for (const tex of man.textures.filter(filtre)) {
    for (const [cle, v] of Object.entries(tex.variantes)) {
      if (opts.variantes && !opts.variantes.includes(cle)) continue;
      const rep = { id: tex.id, usage: tex.usage, variante: cle, fichier: v.fichier, w: v.w, h: v.h };
      try {
        const tf = performance.now();
        const octets = await P.lireOctets(`${base}/${v.fichier}`);
        rep.fetch_ms = performance.now() - tf; rep.octets = octets.length;
        const td = performance.now();
        const bitmap = await P.decoderImage(octets, "image/webp");
        rep.decodage_ms = performance.now() - td; rep.bitmap = [bitmap.width, bitmap.height];
        gl.getError();
        const tu = performance.now();
        const r = P.televerserImage(gl, { w: bitmap.width, h: bitmap.height, bitmap }, tex);
        gl.finish();
        rep.televersement_ms = performance.now() - tu; rep.gl_erreur = gl.getError(); rep.format_gl = r.interne === gl.SRGB8_ALPHA8 ? "SRGB8_ALPHA8" : r.interne === gl.RG8 ? "RG8" : r.interne === gl.R8 ? "R8" : r.interne === gl.RGBA8 ? "RGBA8" : String(r.interne);
        rep.repli = r.repli; rep.octets_gpu = r.octets;
        const w = bitmap.width, h = bitmap.height, pts = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, h >> 1], [w >> 2, h >> 3], [(3 * w) >> 2, (5 * h) >> 3], [7, h - 9], [w - 13, 5]];
        rep.echantillons = pts.map(([x, y]) => ({ x, y, rgba: lireTexel(r.tex, x, y) }));
        bitmap.close(); gl.deleteTexture(r.tex);
      } catch (e) { rep.erreur = String(e && e.message || e); }
      lignes.push(rep);
    }
  }
  // DecompressionStream et CompressionStream : un aller-retour, puis le vrai tampon de la salle d'essai
  const dec = {};
  try {
    const brut = new Uint8Array(4096).map((_, i) => (i * 7) & 255);
    for (const fmt of ["deflate-raw", "gzip"]) {
      const z = new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new CompressionStream(fmt))).arrayBuffer());
      const r = await P.inflater(z, fmt);
      dec[fmt] = { octets_z: z.length, identique: r.length === brut.length && r.every((x, i) => x === brut[i]) };
    }
  } catch (e) { dec.erreur = String(e && e.message || e); }
  gl.deleteTexture(tCible); gl.deleteFramebuffer(fbo); gl.deleteProgram(sonde.p);
  return { lignes, decompression: dec, violations: violations.slice(), formats: { RG8_sans_repli: lignes.filter(l => l.format_gl === "RG8").length, R8_sans_repli: lignes.filter(l => l.format_gl === "R8").length, repli: lignes.filter(l => l.repli).length } };
}

// ---------- ce que la QA lit ----------
function infoCarte() {
  const gl = S.gl, di = gl.getExtension("WEBGL_debug_renderer_info");
  return { version: gl.getParameter(gl.VERSION), glsl: gl.getParameter(gl.SHADING_LANGUAGE_VERSION), vendeur: di ? gl.getParameter(di.UNMASKED_VENDOR_WEBGL) : null, carte: di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : null,
    max_texture: gl.getParameter(gl.MAX_TEXTURE_SIZE), aniso_max: (gl.getExtension("EXT_texture_filter_anisotropic") || {}).MAX_TEXTURE_MAX_ANISOTROPY_EXT ? gl.getParameter(gl.getExtension("EXT_texture_filter_anisotropic").MAX_TEXTURE_MAX_ANISOTROPY_EXT) : null,
    extensions: gl.getSupportedExtensions().filter(x => /parallel|float|anisotropic|disjoint|shared|bptc|s3tc|astc|etc/i.test(x)) };
}

window.__TRANCHE_QA = {
  pret: null,
  etat() {
    return { pret: document.documentElement.dataset.pret === "1", erreurs: S.erreurs, violations: violations.slice(), reglage: { ...reglage }, cam: { ...cam }, appels: S.appels, triangles: S.triangles,
      taille: [canvas.width, canvas.height], budget: S.cibles ? { ...P.budget(S.compteur), cibles_octets: S.cibles.octets } : P.budget(S.compteur), carte: S.gl ? infoCarte() : null, demarrage_ms: S.demarrage_ms || null,
      compilation: S.compilation ? { total_ms: S.compilation.total_ms, lies_ms: S.compilation.lies_ms, parallele: S.compilation.parallele, programmes: S.compilation.programmes.map(({ prog, ...r }) => r) } : null,
      chargement: S.chargement || null, salles: [...S.salles.values()].map(s => ({ id: s.id, lots: s.gpu.lots.length, images: s.images })) };
  },
  aller(x, y, z, yaw = 0, pitch = 0) { Object.assign(cam, { x, y, z, yaw, pitch }); return dessiner(); },
  regler(k, v) { reglage[k] = v; return dessiner(); },
  dessiner,
  t0,
  /** T1 relancé à la demande (autre palier, autres variantes) : compile tout et rend le rapport. */
  async t1() { const r = await compiler(listeProgrammes()); for (const p of r.programmes) { if (p.prog) p.prog = undefined; } return r; },
  /** Les coordonnées d'écran (pixels de la toile, origine en haut à gauche) d'un point du monde, ou null s'il est derrière la caméra. */
  projeter(x, y, z) {
    const [w, h] = tailleToile(), m = matriceVP(w, h);
    const c = [0, 1, 2, 3].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
    if (c[3] <= 0) return null;
    return [(c[0] / c[3] * 0.5 + 0.5) * w, (1 - (c[1] / c[3] * 0.5 + 0.5)) * h, c[2] / c[3]];
  },
  /** La valeur linéaire (flottante, avant le film) d'un pixel de la toile : c'est ce que le nuanceur de surface a écrit. */
  lireScene(px, py) {
    const gl = S.gl; dessiner();
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.cibles.fbo);
    const o = new Float32Array(4); gl.readPixels(Math.round(px), S.cibles.h - 1 - Math.round(py), 1, 1, gl.RGBA, gl.FLOAT, o);
    return Array.from(o);
  },
  /** Le pixel final (après le film), en 8 bits. */
  lireImage(px, py) {
    const gl = S.gl; dessiner(); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const o = new Uint8Array(4); gl.readPixels(Math.round(px), canvas.height - 1 - Math.round(py), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o);
    return Array.from(o);
  },
  /** Une pré-mesure du temps d'image (pas l'épreuve T5, qui demande le vrai paquet) : n images au pas de requestAnimationFrame, temps GPU par requête de
   *  minuterie (EXT_disjoint_timer_query_webgl2) et temps de script. Les dix premières images ne comptent pas. */
  async medir(n = 120) {
    const gl = S.gl, ext = gl.getExtension("EXT_disjoint_timer_query_webgl2"), gpu = [], cpu = [], attente = [];
    // chauffe : la carte tient ses fréquences basses tant qu'elle s'ennuie (210 MHz au repos) ; deux secondes d'images enchaînées sans attendre l'écran les montent
    const t00 = performance.now(); while (performance.now() - t00 < 2000) { dessiner(); gl.finish(); if ((performance.now() - t00) % 500 < 20) await new Promise(r => setTimeout(r, 0)); }
    const relever = () => { while (attente.length && gl.getQueryParameter(attente[0], gl.QUERY_RESULT_AVAILABLE)) { const q = attente.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } };
    for (let i = 0; i < n + 10; i++) {
      let q2 = null; if (ext) { q2 = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q2); }
      const t = performance.now(); dessiner(); const c = performance.now() - t;
      if (ext) { gl.endQuery(ext.TIME_ELAPSED_EXT); attente.push(q2); }
      if (i >= 10) cpu.push(c);
      await new Promise(r => requestAnimationFrame(r));
      if (ext) relever();
    }
    if (ext) { for (let k = 0; k < 20 && attente.length; k++) { await new Promise(r => requestAnimationFrame(r)); relever(); } }
    const stat = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), p = f => b[Math.min(b.length - 1, Math.floor(f * b.length))]; return { n: b.length, mediane: p(0.5), p95: p(0.95), max: b[b.length - 1] }; };
    return { taille: [canvas.width, canvas.height], appels: S.appels, triangles: S.triangles, minuterie: !!ext, gpu_ms: stat(gpu.slice(10)), script_ms: stat(cpu) };
  },
  async salle(id) { return chargerEtPoser(id); },
  libererSalle(id) { const s = S.salles.get(id); if (s) { s.gpu.liberer(); S.salles.delete(id); } return P.budget(S.compteur); },
};
window.__TRANCHE_QA.pret = demarrer().catch(e => { erreur("démarrage", e); throw e; });
