// The museum as a place (tiers 1 and 2): the same building, the same works, in real matter and real light. Each room has
// its floor (the one the sound already hears: stone, concrete, tiles, wood, the rug), its walls of plaster under a ceiling
// at its height (lieu.js), its lamps where a museum hangs them (eclairage.js): spots on the works, the night through
// Aether's oculus, the red of the darkroom, the warm lamp over the lectern. What stands on the floor darkens it at its foot
// (a light baked once per room), the corners darken, the floors shine where the lamps are. The picture is drawn in linear
// light into a high-range target (multisampled), then bloom, tone mapping, a little grain: a camera, not a model.
//
// WebGL2 only (GLSL ES 3.00), and a colour buffer in floats; without them createLieu returns null and musee.js keeps the
// museum of today (rendu.js, tier 0). The page side (musee.js) drives it as it drives rendu.js: size(), frame(), projeter(),
// destroy(), reglage(). Grafts (ajouts.js) are taken and not called at these tiers: none exists, and the place draws in a
// high-range target that a graft written for rendu.js would not expect.
import { mat4 } from "../world/gl.js?v=20261025-r28";
import * as BAT from "./batiment.js?v=20261103-r1";
import { SALLES, MURS, PORTES, OEUVRES, CARTE, MEUBLES, MAQUETTE, enMaquette, EPAISSEUR, PORTE_HAUT, PLAN_D_AUJOURDHUI } from "./batiment.js?v=20261103-r1";
import { HAUTEURS, airEn } from "./lieu.js?v=20261103-r1";
import { LAMPES, SOLS, CODE_SOL, TAPIS, EXPOSITION, AMBIANTE, ambianteDe, CORNICHE, OBSTACLES, MURS_DE, BLANCS, ETAT_CIEL, REFLET_ACTIF, ROUGE_INACTINIQUE, lampesDePlan,
  SOIR_SALLES, REGLAGE_CIEL, creerLumiereDuCiel, boitesDuBati, boitesPourCellule, ombreDuSoleil } from "./eclairage.js?v=20261103-r1";
import { analyserPlan, creerCibles, celluleEn, batirSalles, batirAppareils, cuireSols, cellulesVisibles } from "./lieu-salles.js?v=20261103-r1";
import { signCanvas, ecranCanvas, token, tokenLin, lineaire, font, atlasDeSignes } from "./enseignes.js?v=20261103-r1";
import { enDeux } from "./geometrie.js?v=20261103-r1";
import { M, lumiere, Q, Qg, B, O, CYL, DISQUE, ligne, cercle, cadreLignes, face } from "./lieu-formes.js?v=20261103-r1";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const salleDe = (x, z) => SALLES.find(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) || null;
const hauteur = id => HAUTEURS[id] ?? 4.2;
const ORDRE_SALLES = SALLES.map(s => s.id);
// The objects of the place (lieu-objets.js: the furniture, the works, the trees, the signs) are the other lot's; a plan that is not today's draws
// them when that module is there, and without them when it is not (the rooms, the walls, the light and the sky stand on their own).
// A module that does not load is said (the QA fails on it: a place without its furniture is not a green place), not swallowed.
let echecObjets = null;
const OBJETS = PLAN_D_AUJOURDHUI ? null : await import("./lieu-objets.js?v=20261103-r1").catch(e => { echecObjets = String(e && e.message || e).slice(0, 400) || "(no message)"; return null; });

// ---------- Matter ----------
// A material: c (albedo, linear; for a light, its colour), r (roughness), e (baked light, or a light's strength), k (kind).
// Kinds: 0 lacquer/plastic, 1 plaster (walls), 2 ceiling, 3 wood, 4 fabric, 5 metal, 6 light (emission only), 7 paper, 8 liquid.
const MUR = M([0.07, 0.058, 0.078], 0.9, 1), PLAFOND = M([0.035, 0.03, 0.04], 0.95, 2);
const LAQUE = M([0.012, 0.011, 0.014], 0.26, 0), NOIR = M([0.016, 0.015, 0.018], 0.42, 0), NOIR_MAT = M([0.02, 0.019, 0.022], 0.75, 0);
const NOYER = M([0.05, 0.029, 0.019], 0.55, 3), CHENE = M([0.11, 0.07, 0.042], 0.5, 3), TISSU = M([0.022, 0.02, 0.026], 1, 4);
const LAITON = M([0.6, 0.43, 0.2], 0.34, 5), ACIER = M([0.42, 0.42, 0.44], 0.32, 5), CARTON = M([0.6, 0.58, 0.55], 0.85, 7);
const BAC = M([0.42, 0.41, 0.4], 0.3, 0), LIQUIDE = M([0.006, 0.006, 0.007], 0.04, 8), BOIS_PINCE = M([0.3, 0.2, 0.12], 0.7, 3);


// How soft AlmaS' lamp is up close (m2 added to d2 in the attenuation; a point lamp has 0.3): a wall 30 cm from her was a hot patch of 3.2 % of the picture (the carte, B3).
const SOUPLESSE_ALMAS = 1.0;

// ---------- Shaders (GLSL ES 3.00) ----------
const V300 = "#version 300 es\nprecision highp float;\n";
// The light of a room: up to NL lamps (spot or point), a cove along the top of the walls, the bounce (ambient).
const LUMIERE = `
#define PI 3.14159265
uniform vec4 uLP[NL]; uniform vec4 uLC[NL]; uniform vec4 uLD[NL]; uniform int uNL;
uniform vec3 uAmb; uniform vec4 uCove; uniform float uH;
// The low sun, on the open air only (C1, D170 (d) 391): uSD = (the direction toward it, 1 where it shines on this room's surfaces else 0), uSC = its light; the volumes of the
// buildings that shade it (up to six: a rectangle x0 z0 x1 z1 and a height each, a soft edge). Zero everywhere else: the room's lamps are the whole light.
uniform vec4 uSD; uniform vec3 uSC; uniform vec4 uOc[6]; uniform float uOh[6];
float ombreSoleil(vec3 P) {
  vec3 d = uSD.xyz;
  vec3 iv = vec3(abs(d.x) < 1e-5 ? 1e5 : 1. / d.x, abs(d.y) < 1e-5 ? 1e5 : 1. / d.y, abs(d.z) < 1e-5 ? 1e5 : 1. / d.z);
  float s = 1.;
  for (int i = 0; i < 6; i++) {
    vec4 r = uOc[i];
    if (r.z <= r.x) continue;
    vec3 a = (vec3(r.x, 0., r.y) - P) * iv, b = (vec3(r.z, uOh[i], r.w) - P) * iv;
    vec3 tn = min(a, b), tf = max(a, b);
    float n = max(max(tn.x, tn.y), tn.z), f = min(min(tf.x, tf.y), tf.z);
    if (f > .02) s = min(s, 1. - smoothstep(0., .35 * (1. + .1 * max(n, 0.)), f - max(n, 0.)));
  }
  return s;
}
void eclairer(vec3 P, vec3 N, vec3 V, float rough, vec3 F0, out vec3 diff, out vec3 spec) {
  diff = vec3(0.); spec = vec3(0.);
  float NdV = max(dot(N, V), 1e-3);
  for (int i = 0; i < NL; i++) {
    if (i >= uNL) break;
    vec4 lp = uLP[i]; vec3 L = lp.xyz - P; float d2 = max(dot(L, L), 1e-4), d = sqrt(d2); L /= d;
    float NdL = dot(N, L);
    if (NdL <= 0.) continue;
    float w = clamp(1. - (d2 * d2) / (lp.w * lp.w * lp.w * lp.w), 0., 1.);
    vec4 lc = uLC[i], ld = uLD[i];
    // A lamp of a size: a point lamp softens its near field by 0.3 m2; AlmaS' (no cone, ld.w >= 2) by ld.w - 2, so that a wall 30 cm from her is not a hot patch (B3, D170 (d) 490).
    float att = w * w / (d2 + (lc.w < -1.5 && ld.w > 1.5 ? ld.w - 2. : 0.3));
    if (lc.w > -1.5) att *= smoothstep(lc.w, ld.w, dot(-L, ld.xyz));
    if (att <= 0.) continue;
    // A lamp has a size: the highlight widens with it (a sphere of about 8 cm).
    float a = clamp(rough * rough + 0.04 / d, 0.003, 1.), a2 = a * a, k = a * 0.5;
    vec3 Hh = normalize(L + V); float NdH = max(dot(N, Hh), 0.), VdH = max(dot(V, Hh), 0.);
    float dd = NdH * NdH * (a2 - 1.) + 1.;
    float D = a2 / (PI * dd * dd);
    float G = NdL / (NdL * (1. - k) + k) * NdV / (NdV * (1. - k) + k);
    vec3 F = F0 + (1. - F0) * pow(1. - VdH, 5.);
    vec3 rad = lc.rgb * att * NdL;
    diff += rad; spec += rad * F * min(D * G / (4. * NdL * NdV), 60.);
  }
  if (uSD.w > .5) {
    vec3 L = uSD.xyz; float NdL = dot(N, L);
    if (NdL > 0.) {
      vec3 rad = uSC * ombreSoleil(P + N * .03) * NdL;
      float a = clamp(rough * rough + .004, .003, 1.), a2 = a * a, k = a * .5;
      vec3 Hh = normalize(L + V); float NdH = max(dot(N, Hh), 0.), VdH = max(dot(V, Hh), 0.);
      float dd = NdH * NdH * (a2 - 1.) + 1.;
      float D = a2 / (PI * dd * dd);
      float G = NdL / (NdL * (1. - k) + k) * NdV / (NdV * (1. - k) + k);
      vec3 F = F0 + (1. - F0) * pow(1. - VdH, 5.);
      diff += rad; spec += rad * F * min(D * G / (4. * NdL * NdV), 60.);
    }
  }
}
uniform vec3 uFog; uniform float uDens; uniform vec3 uEye;
vec3 brume(vec3 c, vec3 P) { float d = length(uEye - P); return mix(c, uFog, 1. - exp(-uDens * uDens * d * d)); }
`;
// Value noise from the site's noise texture (gl.js noiseTexture: one fetch per octave), and what a bump needs of it: a noise that has no
// step (bruit2: quintic, so the slope is continuous), its slope worked out by hand (bruitD: no screen derivative, which a pixel
// quad can only guess and which turns every detail finer than three pixels into blocks and dots), a groove and a rough surface
// that both let go of what the pixel cannot hold.
const BRUIT = `
precision highp sampler2D;
uniform sampler2D uNoise;
float bruit(vec3 x) { vec3 p = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  vec2 uv = p.xy + vec2(37., 17.) * p.z + f.xy; vec2 rg = textureLod(uNoise, (uv + .5) / 256., 0.).xy; return mix(rg.x, rg.y, f.z); }
float bruit2(vec2 x) { vec2 p = floor(x), f = fract(x); f = f * f * f * (f * (f * 6. - 15.) + 10.); return textureLod(uNoise, (p + f + .5) / 256., 0.).x; }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// The same noise with its slope: (height, d/dx, d/dy), from the four texels (Quilez's noised, quintic).
vec3 bruitD(vec2 x) {
  vec2 p = floor(x), f = x - p, u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  ivec2 i = ivec2(p) & 255;
  float a = texelFetch(uNoise, i, 0).x, b = texelFetch(uNoise, (i + ivec2(1, 0)) & 255, 0).x, c = texelFetch(uNoise, (i + ivec2(0, 1)) & 255, 0).x, d = texelFetch(uNoise, (i + ivec2(1, 1)) & 255, 0).x;
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du.x * (k1 + k4 * u.y), du.y * (k2 + k4 * u.x));
}
// 1 where the pixel (pf metres) is a tenth of the pattern's period (cycles a metre: f) or less, 0 where it is more than a third of it.
float bande(float pf, float f) { return 1. - smoothstep(.08, .3, pf * f); }
// A joint's mask for the colour: never thinner than a pixel and a half.
float joint(float d, float w) { float fw = fwidth(d) + 1e-5; return 1. - smoothstep(w, w + fw * 1.5, d); }
// A groove for the bump, d metres from its axis, half width w, depth prof: (height, slope along d). Soft over at least three pixels, and
// shallower by as much when the pixel is wider than it: a joint seen from afar fades, it does not sparkle.
vec2 rainure(float d, float w, float prof) {
  float e = max(w * 1.5, fwidth(d) * 3.), t = clamp(d / e, 0., 1.), k = prof * min(1., w * 1.5 / e);
  return vec2(-k * (1. - t * t * (3. - 2. * t)), k * 6. * t * (1. - t) / e);
}
// The plane turned by a (radians): a value noise has its lattice along the axes, and every octave on the same lattice reads as a grid.
vec2 tourne(vec2 x, float a) { float c = cos(a), s = sin(a); return vec2(c * x.x - s * x.y, s * x.x + c * x.y); }
// The colour's grain in the plane q (metres), around 0: three octaves from f cycles a metre, each 2.9 times finer, each on its own turn of the lattice,
// each gone when the pixel (pf metres) can no longer hold it: from afar the grain is the larger one, from close by, all three.
float grain(vec2 q, float pf, float f) {
  float r = 0., a = 1., s = 0.;
  for (int i = 0; i < 3; i++) { r += a * bande(pf, f) * (bruit2(tourne(q * f, .7 + .8 * float(i)) + float(i) * vec2(13.1, 7.7)) - .5); s += a; f *= 2.9; a *= .6; }
  return r / s;
}
// A rough surface in the plane q (metres): (height in metres, slope per metre in x and y). Four octaves from f cycles a metre, each 2.7 times
// finer and a third as high, each on a lattice of its own turn, each gone as soon as the pixel (pf metres) covers a third of its period:
// a millimetre of grain a pixel, nothing that glitters when we step back.
vec3 rugueux(vec2 q, float pf, float f, float A) {
  vec3 r = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float w = bande(pf, f), a = .3 + .55 * float(i), c = cos(a), s = sin(a);
    if (w > 0.) { vec3 n = bruitD(tourne(q * f, a) + float(i) * vec2(31.7, 11.3)); r += A * w * vec3(n.x - .5, f * vec2(c * n.y + s * n.z, -s * n.y + c * n.z)); }
    f *= 2.7; A *= .33;
  }
  return r;
}
`;
// A bump with no UV (C8): the matter gives the slope of its own height in its plane (q: metres), T and B the plane's two axes: the normal leans against it.
const BOSSE = `
vec3 bosseQ(vec3 N, vec3 T, vec3 B, vec2 g, float s) { return normalize(N - s * (g.x * T + g.y * B)); }
`;
const SOLIDE_VS = `${V300}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNorm; layout(location = 2) in vec3 aCol; layout(location = 3) in vec3 aMat;
uniform mat4 uVP; out vec3 vW, vN, vC, vM;
uniform vec3 uRot;                       // a part that turns about a vertical axis (the model-maker's lamp): the axis (x, z) and the angle; an angle of 0 turns nothing
void main() {
  vec3 p = aPos, n = aNorm;
  if (uRot.z != 0.) { float c = cos(uRot.z), s = sin(uRot.z); vec2 d = p.xz - uRot.xy; p.xz = uRot.xy + vec2(c * d.x - s * d.y, s * d.x + c * d.y); n.xz = vec2(c * n.x - s * n.y, s * n.x + c * n.y); }
  vW = p; vN = n; vC = aCol; vM = aMat; gl_Position = uVP * vec4(p, 1.);
}`;
// Walls, ceilings, furniture, works: one program for the room, the kind of matter decides the rest.
const SOLIDE_FS = `${V300}#define NL __NL__
${LUMIERE}${BRUIT}${BOSSE}
uniform vec4 uRect; uniform vec4 uOculus;
// The evening lamps' own light (C1): a vertex of an evening lamp's fitting carries its group in its emission (100 times the group, plus the emission); the group's brightness
// comes by uSoir (0 to 1), and group 0 (every other vertex) is as it is.
uniform float uSoir[6];
uniform float uMouille;                                  // the rain: the open air's walls darken a little and shine a little more (0: dry)
float emission(float e) { float g = floor(e / 100.); return g < .5 ? e : (e - 100. * g) * uSoir[int(g)]; }
in vec3 vW, vN, vC, vM; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW), alb = vC, F0 = vec3(0.04);
  float rough = vM.x, kind = vM.z, ao = 1.;
  float far = clamp(fwidth(vW.x + vW.y + vW.z) * 60., 0., 1.);
  float pf = max(length(dFdx(vW)), length(dFdy(vW)));   // what a pixel reaches on the matter, in metres
  float em = emission(vM.y);
  if (kind > 5.5 && kind < 6.5) { o = vec4(brume(alb * em, vW), 1.); return; }   // a light: its own colour, nothing else
  vec3 P = vW;
  float dx = min(P.x - uRect.x, uRect.z - P.x), dz = min(P.z - uRect.y, uRect.w - P.z);
  bool plan = abs(N.y) > .7;                          // the matter's plane: a floor or a ceiling by x and z, a wall by its length and its height
  vec2 q = plan ? P.xz : vec2(dot(P.xz, vec2(-N.z, N.x)), P.y);
  vec3 T = plan ? vec3(1., 0., 0.) : normalize(vec3(-N.z, 0., N.x)), Bt = plan ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
  vec3 H = vec3(0.); float bs = 0.;                   // the relief: height, slope in the plane; how far the light leans on it
  if (kind < 0.5) {                                   // lacquer, plastic: smooth, a slight unevenness
    rough = clamp(rough + (bruit(P * 7.) - .5) * .08, .05, 1.);
  } else if (kind < 1.5) {                            // plaster: mottled, a fine grain, a trowel's unevenness, a skirting board, a shadow gap under the ceiling
    float n = bruit(P * 1.7) * .6 + bruit(P * 9.) * .4;
    alb *= .86 + .28 * n;
    alb *= 1. + .12 * (bruit2(tourne(q, .6) * 110.) - .5) * bande(pf, 110.) + .07 * (bruit2(tourne(q, 1.1) * 23. + 7.) - .5) * bande(pf, 23.);
    H = rugueux(q, pf, 22., .0002); bs = 4. * (1. - far);
    if (P.y < .085) { alb *= .38; rough = .42; if (P.y > .07) N = normalize(N + vec3(0., .6, 0.)); }
    ao *= mix(1., .3, smoothstep(uH - .04, uH - .008, P.y) * (1. - smoothstep(uH + .05, uH + .3, P.y)));   // (a facade above the ceiling's height, in the open, has no ceiling to shade it)
    ao *= 1. - .42 * exp(-P.y * 4.2);
    ao *= 1. - .32 * exp(-max(uH - P.y, 0.) * 4.5);       // (max: a wall taller than its room's height, a courtyard facade, must not blow the exponential up: infinite, then NaN, then white)
    ao *= 1. - .34 * exp(-max(abs(N.x) > .5 ? dz : dx, 0.) * 3.5);
  } else if (kind < 2.5) {                            // the ceiling: Aether's oculus is a hole in it
    if (uOculus.w > .5 && length(P.xz - uOculus.xy) < uOculus.z) discard;
    alb *= .9 + .2 * bruit(P * 2.3);
    ao *= 1. - .45 * exp(-min(dx, dz) * 3.);
  } else if (kind < 3.5) {                            // wood: its grain along its length, a board's tone
    float along = abs(N.x) > .5 ? P.z : P.x;
    float g = bruit(vec3(along * 1.2, P.y * 38., (abs(N.x) > .5 ? P.x : P.z) * 38.));
    alb *= .72 + .5 * g; rough = clamp(rough + (g - .5) * .2, .2, .9);
  } else if (kind < 4.5) {                            // fabric: rough, a fine weave
    alb *= .8 + .4 * mix(.5, bruit(P * 140.), bande(pf, 140.)); rough = 1.;
  } else if (kind < 5.5) {                            // metal: its colour is in its reflection
    F0 = alb; alb = vec3(0.); rough = clamp(rough + (bruit(P * 12.) - .5) * .1, .08, 1.);
  } else if (kind < 7.5) {                            // paper, card
    alb *= .92 + .08 * mix(.5, bruit(P * 30.), bande(pf, 30.));
  } else if (kind < 8.5) {                            // a liquid: black, a mirror
    rough = .04; F0 = vec3(.02);
  } else {                                            // the matters of any plan: board-marked concrete, brick, stone, tile, bark, earth
    bs = 4. * (1. - far);
    if (kind < 9.5) {                                 // board-marked concrete: boards of 2.4 x 1.2 m, a joint, tie holes every 60 cm, a sandy grain
      vec2 f = fract(q / vec2(2.4, 1.2)); float ex = min(f.x, 1. - f.x) * 2.4, ey = min(f.y, 1. - f.y) * 1.2, d = min(ex, ey);
      vec2 gd = ex < ey ? vec2(f.x < .5 ? 1. : -1., 0.) : vec2(0., f.y < .5 ? 1. : -1.);
      float m = bruit(vec3(q * .8, 1.)) * .6 + bruit(vec3(q * 3.1, 2.)) * .4;
      alb *= .75 + .5 * m; float j = joint(d, .0025); alb *= 1. - .45 * j;
      vec2 g = fract(q / .6 + .5) - .5; float rt = length(g) * .6;
      float tie = 1. - smoothstep(.012, .02, rt); alb *= 1. - .7 * tie * (1. - far);
      alb *= 1. + .14 * (bruit2(q * 190.) - .5) * bande(pf, 190.);
      rough = .7 + .1 * m;
      vec2 rj = rainure(d, .003, .003), rh = rainure(max(rt - .012, 0.), .005, .004);
      H = rugueux(q, pf, 14., .0016);
      H.x += rj.x + rh.x; H.yz += rj.y * gd + rh.y * (length(g) > 1e-4 ? normalize(g) : vec2(0.));
    } else if (kind < 10.5) {                         // brick 23 x 7.5 cm in running bond, a recessed mortar joint, each brick its own tone and its own skin
      float row = floor(q.y / .075), x = q.x / .23 + mod(row, 2.) * .5; vec2 cell = vec2(floor(x), row); float t = h21(cell + 5.);
      vec2 fr = vec2(fract(x), fract(q.y / .075)); float ex = min(fr.x, 1. - fr.x) * .23, ey = min(fr.y, 1. - fr.y) * .075, d = min(ex, ey);
      vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
      float j = joint(d, .005) * (1. - far * .8);
      alb *= (.7 + .6 * t) * (.85 + .3 * mix(.5, bruit(vec3(q * 30., t)), bande(pf, 30.))); alb = mix(alb, vec3(.24, .22, .19), j); rough = mix(.6 + .2 * t, .9, j);
      vec2 rj = rainure(d, .005, .003);
      H = rugueux(q + cell * vec2(3.7, 1.9), pf, 45., .00025);
      H.x += rj.x; H.yz += rj.y * gd;
    } else if (kind < 11.5) {                         // stone blocks of 60 x 30 cm, a joint, each block a little swollen
      float row = floor(q.y / .3), x = q.x / .6 + h21(vec2(row, 2.)) * 3.; vec2 cell = vec2(floor(x), row); float t = h21(cell + 7.);
      vec2 fr = vec2(fract(x), fract(q.y / .3)); float ex = min(fr.x, 1. - fr.x) * .6, ey = min(fr.y, 1. - fr.y) * .3, d = min(ex, ey);
      vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
      float j = joint(d, .008);
      float v = bruit(vec3(q * 4., t * 5.));
      alb *= (.75 + .5 * t) * (.8 + .4 * v); alb *= 1. + .16 * (bruit2(q * 85. + cell) - .5) * bande(pf, 85.) + 1.1 * grain(q + cell * vec2(1.7, 3.1), pf, 14.); alb = mix(alb, alb * .35, j * (1. - far)); rough = .7 + .15 * v;
      vec2 rj = rainure(d, .008, .004); vec3 sw = bruitD(q * 4. + vec2(t * 57., t * 31.));
      H = rugueux(q + cell * vec2(5.1, 2.3), pf, 20., .0005);
      H.x += rj.x + .003 * (sw.x - .5); H.yz += rj.y * gd + .003 * 4. * sw.yz;
    } else if (kind < 12.5) {                         // tiles of 30 x 10 cm, a thin joint, each a little askew
      float row = floor(q.y / .1), x = q.x / .3 + mod(row, 2.) * .5; vec2 cell = vec2(floor(x), row); float t = h21(cell);
      vec2 fr = vec2(fract(x), fract(q.y / .1)); float ex = min(fr.x, 1. - fr.x) * .3, ey = min(fr.y, 1. - fr.y) * .1, d = min(ex, ey);
      vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
      float j = joint(d, .0016);
      alb *= (.88 + .2 * t) * (.9 + .15 * bruit(vec3(q * 2.5, 1.))); alb = mix(alb, vec3(.3, .29, .28), j * (1. - far)); rough = mix(.15 + .1 * t, .8, j);
      N = normalize(N + vec3((t - .5) * .02, (h21(cell + 4.) - .5) * .02, 0.));
      vec2 rj = rainure(d, .0016, .0008);
      H.x = rj.x; H.yz = rj.y * gd;
    } else if (kind < 13.5) {                         // bark: furrows along its height
      vec3 nb = bruitD(vec2(q.x * 25., q.y * 2.5)); float g = nb.x;
      alb *= .6 + .8 * g; rough = .95;
      H = rugueux(q, pf, 60., .0014);
      H.x += .01 * (nb.x - .5); H.yz += .01 * vec2(25., 2.5) * nb.yz;
    } else {                                          // damp earth
      float a = bruit(P * 6. + 5.); alb *= .7 + .6 * a; rough = .95;
      H = rugueux(q, pf, 16., .0035);
    }
  }
  N = bosseQ(N, T, Bt, H.yz, bs);
  alb *= 1. - .15 * uMouille; rough = mix(rough, rough * .7, uMouille);
  // Whatever stands on the floor is darker at its foot (the light from the floor does not reach it).
  if (kind < .5 || kind > 2.5) ao *= 1. - .35 * exp(-P.y * 7.);
  vec3 diff, spec; eclairer(P, N, V, rough, F0, diff, spec);
  float cove = abs(N.y) < .5 ? exp(-max(uH - P.y, 0.) * 2.) * mix(1., .2, smoothstep(uH, uH + .3, P.y)) : (N.y < -.5 ? .55 * exp(-min(dx, dz) * 1.2) : 0.);
  vec3 c = alb / PI * diff * mix(1., ao, .55) + spec * mix(1., ao, .8) + alb * (uAmb + uCove.rgb * uCove.a * cove) * ao + alb * em;
  o = vec4(brume(c, P), 1.);
}`;
// The floor: its matter by room (uSol: 0 stone, 1 concrete, 2 tiles, 3 wood), the rug of Game Development, the dark at the
// walls' feet and under what stands (uAO: baked once per room), the lamps' highlights.
const SOL_VS = `${V300}
layout(location = 0) in vec3 aPos; uniform mat4 uVP; out vec3 vW;
void main() { vW = aPos; gl_Position = uVP * vec4(aPos, 1.); }`;
const SOL_FS = `${V300}#define NL __NL__
${LUMIERE}${BRUIT}
uniform int uSol; uniform vec4 uRect; uniform vec4 uTapis; uniform sampler2D uAO, uRefl; uniform vec3 uLaiton, uTapisCol;
uniform vec2 uReflUV; uniform float uReflK, uReflMax;
in vec3 vW; out vec4 o;
void main() {
  vec2 p = vW.xz; vec3 N = vec3(0., 1., 0.), V = normalize(uEye - vW), F0 = vec3(.04);
  float far = clamp(fwidth(p.x) * 60., 0., 1.);          // fine detail fades where a pixel covers it
  vec3 alb; float rough;
  if (uSol == 0) {                                      // stone slabs, a metre; brass every four (the museum's grid)
    vec2 cell = floor(p), f = fract(p);
    float t = h21(cell), v = bruit(vec3(p * 1.3, t * 7.)), v2 = bruit(vec3(p * 6., 3.));
    alb = vec3(.034, .03, .038) * (.88 + .24 * t) * (.8 + .45 * v);
    alb += vec3(.02, .018, .022) * smoothstep(.62, .78, v2) * (1. - far);    // its veins
    rough = .16 + .12 * bruit(vec3(p * .7, 9.));
    float j = joint(min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)), .0016);
    alb = mix(alb, alb * .35, j * (1. - far)); rough = mix(rough, .7, j * (1. - far));
    vec2 g = abs(fract(p / 4. + .5) - .5) * 4.;
    float b = joint(min(g.x, g.y), .006);
    if (b > 0.) { alb = mix(alb, vec3(0.), b); F0 = mix(F0, uLaiton, b); rough = mix(rough, .3, b); }
    N = normalize(vec3((t - .5) * .012, 1., (h21(cell + 7.) - .5) * .012));
  } else if (uSol == 1) {                               // polished concrete, saw-cut every two metres
    float m = bruit(vec3(p * .45, 1.)) * .6 + bruit(vec3(p * 2.2, 2.)) * .4;
    alb = vec3(.06, .058, .062) * (.7 + .6 * m) + vec3(.012) * step(.93, bruit(vec3(p * 40., 4.))) * (1. - far);
    rough = .22 + .2 * bruit(vec3(p * .9, 5.));
    vec2 g = abs(fract(p / 2. + .5) - .5) * 2.;
    float j = joint(min(g.x, g.y), .0022);
    alb = mix(alb, alb * .3, j * (1. - far)); rough = mix(rough, .8, j);
    if (p.x > uTapis.x && p.x < uTapis.z && p.y > uTapis.y && p.y < uTapis.w) {      // the rug: wool, its border in the room's hue
      float e = min(min(p.x - uTapis.x, uTapis.z - p.x), min(p.y - uTapis.y, uTapis.w - p.y));
      alb = vec3(.02, .019, .024) * (.75 + .5 * bruit(vec3(p * 160., 6.)));
      alb = mix(alb, uTapisCol * .35, smoothstep(.07, .06, e) * smoothstep(.035, .045, e));
      rough = 1.; F0 = vec3(.02);
    }
  } else if (uSol == 2) {                               // glazed tiles, 30 cm: each a little askew, so the light breaks
    vec2 q = p / .3, cell = floor(q), f = fract(q);
    float t = h21(cell);
    alb = vec3(.04, .037, .042) * (.85 + .3 * t);
    rough = .09 + .05 * t;
    float j = joint(min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * .3, .0022);
    alb = mix(alb, vec3(.05, .048, .05), j * (1. - far)); rough = mix(rough, .85, j);
    N = normalize(vec3((t - .5) * .03, 1., (h21(cell + 3.) - .5) * .03));
  } else {                                              // oak boards, 14 cm wide, staggered
    vec2 q = vec2(p.x, p.y / .14); float row = floor(q.y);
    float x = q.x / 1.2 + h21(vec2(row, 1.)) * 3.; float board = floor(x);
    float t = h21(vec2(row, board));
    float g = bruit(vec3(p.x * 2.5, p.y * 60., t * 9.));
    alb = vec3(.13, .08, .05) * (.6 + .55 * t) * (.75 + .45 * g);
    rough = .38 + .2 * g;
    float j = max(joint(min(fract(q.y), 1. - fract(q.y)) * .14, .0012), joint(min(fract(x), 1. - fract(x)) * 1.2, .0015));
    alb = mix(alb, alb * .3, j * (1. - far)); rough = mix(rough, .8, j);
  }
  vec2 uv = (p - uRect.xy) / (uRect.zw - uRect.xy);
  float ao = texture(uAO, uv).r;
  vec3 diff, spec; eclairer(vW, N, V, rough, F0, diff, spec);
  vec3 c = alb / PI * diff * mix(1., ao, .7) + spec * mix(1., ao, .85) + alb * uAmb * ao;
  // The reflection: the world mirrored under the floor (drawn before, in the mirror pass), read where this pixel is on the
  // screen, moved a little by the matter's tilt, blurred by its roughness; its share is the floor's Fresnel.
  if (uReflK > 0.) {
    float ndv = max(dot(N, V), 0.);
    vec3 Fr = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - ndv, 5.);
    vec2 uv = gl_FragCoord.xy * uReflUV + N.xz * vec2(.6, -.6);
    vec3 r = textureLod(uRefl, uv, clamp(rough * uReflMax, 0., uReflMax)).rgb;
    c += r * Fr * uReflK * mix(1., ao, .5);
  }
  o = vec4(brume(c, vW), 1.);
}`;
// Glass: what it reflects (the room's light) and the little it tints; drawn over the room, premultiplied.
const VERRE_FS = `${V300}#define NL __NL__
${LUMIERE}
in vec3 vW, vN, vC, vM; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vW);
  if (dot(N, V) < 0.) N = -N;
  vec3 diff, spec; eclairer(vW, N, V, .03, vec3(.04), diff, spec);
  float fr = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 R = reflect(-V, N);
  vec3 env = uAmb * 3. + uCove.rgb * uCove.a * .6 * smoothstep(-.2, .8, R.y) + vec3(.012) * smoothstep(.3, 1., R.y);
  vec3 c = spec + fr * env + vC * vM.y;
  float a = clamp(fr * .8 + .05, 0., 1.);
  float f = exp(-uDens * uDens * dot(uEye - vW, uEye - vW));
  o = vec4(c * f, a * f);
}`;
// The night through Aether's oculus: the site's nebula, its stars, slowly turning.
const CIEL_FS = `${V300}
${BRUIT}
uniform vec3 uEye; uniform float uT; uniform vec3 uNebA, uNebB, uNebC;
in vec3 vW, vN, vC, vM; out vec4 o;
float fbm(vec3 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * bruit(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return v; }
void main() {
  vec3 d = normalize(vW - uEye);
  vec3 q = vec3(d.x * 2.4 + uT * .004, d.z * 2.4, d.y * 1.3);
  float n = fbm(q * 1.4), m = fbm(q * 3.1 + n * 1.8 + 4.);
  vec3 c = mix(uNebA, uNebB, smoothstep(.35, .75, n)) * smoothstep(.25, .8, n) * .35 + uNebC * pow(smoothstep(.55, .9, m), 3.) * .25;
  vec2 s = d.xz / max(d.y, .2) * 90.; vec2 cell = floor(s);
  float h = h21(cell); vec2 off = vec2(h21(cell + 1.7), h21(cell + 5.1)) - .5;
  float st = smoothstep(.12, 0., length(fract(s) - .5 - off * .6)) * step(.86, h) * (2. + 6. * h21(cell + 9.)) * (.7 + .3 * sin(uT * (1. + h * 3.) + h * 40.));
  c += vec3(1., .92, .96) * st;
  o = vec4(c, 1.);
}`;
// Lines of light (the map's links, the rings in the showcases), points of light (the map's nodes, AlmaS, the dust).
const LIGNE_VS = `${V300}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec4 aCol; uniform mat4 uVP; uniform vec3 uEye; uniform float uDens; out vec4 vC;
void main() { float d = length(uEye - aPos); vC = vec4(aCol.rgb * aCol.a * exp(-uDens * uDens * d * d), 1.); gl_Position = uVP * vec4(aPos, 1.); }`;
const LIGNE_FS = `${V300} in vec4 vC; out vec4 o; void main() { o = vC; }`;
const POINT_VS = `${V300}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec4 aCol; layout(location = 2) in float aSize;
uniform mat4 uVP; uniform float uScale, uT, uDens; uniform vec3 uEye; out vec4 vC;
void main() {
  vec3 p = aPos;
  if (aSize < 0.) { float s = aCol.a * 13.7; p += vec3(sin(uT * .11 + s), sin(uT * .07 + s * 1.9) * .6, cos(uT * .09 + s * 2.3)) * .18; }
  vec4 c = uVP * vec4(p, 1.); gl_Position = c;
  float want = abs(aSize) * uScale / max(c.w, .05);
  gl_PointSize = clamp(want, 1., 256.);
  float d = length(uEye - p), k = aSize < 0. ? 1. : aCol.a, f = clamp(want, 0., 1.);
  vC = vec4(aCol.rgb * k * exp(-uDens * uDens * d * d) * f * f, 1.);
}`;
const POINT_FS = `${V300} in vec4 vC; out vec4 o;
void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; o = vec4(vC.rgb * (exp(-r * 6.) + .4 * exp(-r * 40.)), 1.); }`;
// A light's beam in the dusty air: brighter where the eye looks through more of it, fading toward its end.
const FAISCEAU_VS = `${V300}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNorm; layout(location = 2) in vec4 aCol;
uniform mat4 uVP; out vec3 vW, vN; out vec4 vC;
void main() { vW = aPos; vN = aNorm; vC = aCol; gl_Position = uVP * vec4(aPos, 1.); }`;
const FAISCEAU_FS = `${V300}
uniform vec3 uEye; uniform float uK; uniform vec3 uTeinte;      // (a tint left at zero is white: the beams of today's plan set none)
in vec3 vW, vN; in vec4 vC; out vec4 o;
void main() { vec3 V = normalize(uEye - vW); float t = vC.a; float e = pow(abs(dot(normalize(vN), V)), 1.6);
  o = vec4(vC.rgb * (uTeinte + step(uTeinte.x + uTeinte.y + uTeinte.z, 1e-9)) * uK * e * (1. - t) * (1. - t) * smoothstep(0., .12, t), 1.); }`;
// The rain (C1, D170 (d) 394): fine streaks, few, that fall at the speed of rain over the open air (and through the oculus), added to the picture; each streak is two vertices
// (its head and its foot) whose place at the time `uT` comes from its phase, so that nothing is moved on the CPU; `uPluie` says how many of them are there at all.
const PLUIE_VS = `${V300}
layout(location = 0) in vec4 aA;          // x, z, phase 0..1, rank 0..1
layout(location = 1) in vec3 aB;          // the lowest and the highest y of its fall, 0 for the head of the streak and 1 for its foot
uniform mat4 uVP; uniform float uT, uPluie, uDens; uniform vec3 uEye, uCol; out vec4 vC;
void main() {
  float span = aB.y - aB.x, y = aB.y - mod(aA.z * span + uT * 8., span), tomb = aB.y - y;
  vec3 p = vec3(aA.x + tomb * .06, y - aB.z * .5, aA.y + tomb * .025);
  float d = length(uEye - p), fade = exp(-uDens * uDens * d * d) * smoothstep(34., 5., d) * (1. - .45 * aB.z) * step(aA.w, uPluie);
  vC = vec4(uCol * fade, 1.);
  gl_Position = uVP * vec4(p, 1.);
}`;
const PLUIE_FS = `${V300} in vec4 vC; out vec4 o; void main() { o = vC; }`;
// Signs (white text in a texture, tinted) and the screen (a picture), in linear light.
const TEXTE_VS = `${V300}
layout(location = 0) in vec2 aCorner; uniform mat4 uVP; uniform vec3 uCenter, uRight, uUp; uniform vec2 uSize; out vec2 vUV;
void main() { vec3 p = uCenter + uRight * aCorner.x * uSize.x + uUp * aCorner.y * uSize.y; vUV = vec2(aCorner.x + .5, .5 - aCorner.y); gl_Position = uVP * vec4(p, 1.); }`;
const TEXTE_FS = `${V300} in vec2 vUV; uniform sampler2D uTex; uniform vec3 uCol; uniform float uK; out vec4 o;
void main() { float a = texture(uTex, vUV).a * uK; o = vec4(uCol * a, min(a, 1.)); }`;
// The signs of a room packed in one atlas and drawn in one go (any plan): the fade with distance, with the height of the view and the
// facing are worked out per vertex.
const TEXTE_LOT_VS = `${V300}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec2 aUV; layout(location = 2) in vec3 aCol; layout(location = 3) in float aK;
layout(location = 4) in vec3 aCenter; layout(location = 5) in vec2 aNrm; layout(location = 6) in float aHaut;
uniform mat4 uVP; uniform vec3 uEye, uRight; uniform float uDens; out vec2 vUV; out vec4 vC;
void main() {
  float d = length(uEye - aCenter), k = exp(-uDens * uDens * d * d) * aK;
  vec4 cc = uVP * vec4(aCenter, 1.);
  bool tourne = aHaut > 1.5;                                 // a billboard: aPos is the corner's offset, turned to face the eye
  if (!tourne && aHaut > .5 && cc.w > .05) k *= clamp((.66 - cc.y / cc.w) / .16, 0., 1.);
  bool vu = (tourne || dot(uEye.xz - aCenter.xz, aNrm) >= 0.) && k >= .02 && d <= 40.;
  gl_Position = vu ? uVP * vec4(tourne ? aCenter + uRight * aPos.x + vec3(0., aPos.y, 0.) : aPos, 1.) : vec4(2., 2., 2., 1.);
  vUV = aUV; vC = vec4(aCol, k);
}`;
const TEXTE_LOT_FS = `${V300} in vec2 vUV; in vec4 vC; uniform sampler2D uTex; out vec4 o;
void main() { float a = texture(uTex, vUV).a * vC.a; o = vec4(vC.rgb * a, min(a, 1.)); }`;
const IMAGE_FS = `${V300} in vec2 vUV; uniform sampler2D uTex; uniform float uK; out vec4 o;
void main() { vec3 c = texture(uTex, vUV).rgb; o = vec4(pow(c, vec3(2.2)) * uK, 1.); }`;
// ---------- The film: bloom down and up, then the picture ----------
const PLEIN_VS = `${V300} layout(location = 0) in vec2 aCorner; out vec2 vUV; void main() { vUV = aCorner * .5 + .5; gl_Position = vec4(aCorner, 0., 1.); }`;
// Down: 13 taps (the « call of duty » filter), the first level keeps only what is bright and tames the single hot pixels.
const BAS_FS = `${V300} uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uPremier; in vec2 vUV; out vec4 o;
vec3 s(vec2 d) { return texture(uSrc, vUV + d * uTexel).rgb; }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
void main() {
  vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2));
  vec3 j = s(vec2(-1, 1)), k = s(vec2(1)), l = s(vec2(-1)), m = s(vec2(1, -1));
  vec3 r;
  if (uPremier > .5) {
    vec3 g0 = (j + k + l + m) * .25, g1 = (a + b + d + e) * .25, g2 = (b + c + e + f) * .25, g3 = (d + e + g + h) * .25, g4 = (e + f + h + i) * .25;
    float w0 = .5 / (1. + lum(g0)), w1 = .125 / (1. + lum(g1)), w2 = .125 / (1. + lum(g2)), w3 = .125 / (1. + lum(g3)), w4 = .125 / (1. + lum(g4));
    r = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
    float br = max(r.r, max(r.g, r.b)), sk = clamp(br - .45, 0., .9);
    r *= max(sk * sk / 3.6, br - .9) / max(br, 1e-4);
  } else r = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125;
  o = vec4(max(r, 0.), 1.);
}`;
const HAUT_FS = `${V300} uniform sampler2D uSrc; uniform vec2 uTexel; in vec2 vUV; out vec4 o;
void main() { vec3 r = vec3(0.);
  r += texture(uSrc, vUV + vec2(-1, 1) * uTexel).rgb + texture(uSrc, vUV + vec2(1, 1) * uTexel).rgb + texture(uSrc, vUV + vec2(-1, -1) * uTexel).rgb + texture(uSrc, vUV + vec2(1, -1) * uTexel).rgb;
  r += 2. * (texture(uSrc, vUV + vec2(0, 1) * uTexel).rgb + texture(uSrc, vUV + vec2(0, -1) * uTexel).rgb + texture(uSrc, vUV + vec2(1, 0) * uTexel).rgb + texture(uSrc, vUV + vec2(-1, 0) * uTexel).rgb);
  r += 4. * texture(uSrc, vUV).rgb;
  o = vec4(r / 16., 1.); }`;
// The picture: the light, its bloom, the exposure, the film's curve (ACES), the lens (a little vignette and fringe),
// the grain, sRGB and a dither so the dark gradients never band.
const FILM_FS = `${V300} uniform sampler2D uScene, uBloom; uniform float uExpo, uBloomK, uT, uGrain; uniform vec2 uRes; in vec2 vUV; out vec4 o;
float h(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec2 d = vUV - .5; float r2 = dot(d, d);
  vec2 ca = d * r2 * .01;
  vec3 c = vec3(texture(uScene, vUV - ca).r, texture(uScene, vUV).g, texture(uScene, vUV + ca).b);
  c += texture(uBloom, vUV).rgb * uBloomK;
  c = aces(c * uExpo * .9);
  c *= mix(1., smoothstep(.85, .18, r2 * 1.9), .32);
  c = pow(max(c, 0.), vec3(1. / 2.2));
  vec2 px = vUV * uRes;
  float g = h(px + fract(uT * 7.31) * 413.) + h(px * 1.37 + fract(uT * 3.17) * 211.) - 1.;
  c += g * uGrain * (1. - .6 * c);
  c += (h(px + 17.3) - .5) / 255.;
  o = vec4(c, 1.);
}`;

// The floors of any plan: uSol is the code of lieu-salles.js CODE_SOL (0 stone, 1 concrete, 2 tiles, 3 oak, 4 brick, 5 terrazzo, 6 wool,
// 7 gravel, 8 earth). The texture says, per texel: R the dark of the walls' and objects' feet, G the sky left over, B the wear.
const SOL_PLAN_FS = `${V300}#define NL __NL__
${LUMIERE}${BRUIT}${BOSSE}
uniform int uSol; uniform vec4 uRect; uniform sampler2D uAO, uRefl;
uniform vec2 uReflUV; uniform float uReflK, uReflMax;
uniform float uMouille, uT; uniform vec4 uDisque;      // the rain on this floor: how wet (0 dry), the time; a disc under the oculus that the rain falls on (x, z, radius, how wet)
in vec3 vW; out vec4 o;
void main() {
  vec2 p = vW.xz; vec3 N = vec3(0., 1., 0.), V = normalize(uEye - vW), F0 = vec3(.04);
  float far = clamp(length(fwidth(p)) * 60., 0., 1.);
  float pf = max(length(dFdx(vW)), length(dFdy(vW)));   // what a pixel reaches on the floor, in metres
  vec3 tx = texture(uAO, (p - uRect.xy) / (uRect.zw - uRect.xy)).rgb;
  float ao = tx.r, ciel = tx.g, usure = tx.b;
  vec3 alb; float rough, bs = 1.;
  vec3 H = vec3(0.);                                    // the relief: height, slope in x and z
  if (uSol == 0) {                                      // stone slabs 1.15 x 0.77 m, staggered, a 3 mm joint, veins, a fine mineral grain
    float row = floor(p.y / .77), x = p.x / 1.15 + h21(vec2(row, 3.)) * 5.;
    vec2 cell = vec2(floor(x), row); float t = h21(cell + 11.);
    float v = bruit(vec3(p * 1.7, t * 9.));
    vec3 vn = bruitD(p * 3.3 + t * vec2(23., 41.) + .35 * bruitD(p * 1.1 + t * 7.).yz);   // veins: where a warped noise crosses one half, a thin line
    float vein = pow(1. - abs(2. * vn.x - 1.), 14.) * (1. - far) * step(.55, t);
    alb = vec3(.095, .092, .088) * (.8 + .4 * t) * (.8 + .4 * v) * (1. + .3 * vein);
    alb *= 1. + .3 * (bruit2(p * 260.) - .5) * bande(pf, 260.) + .12 * (bruit2(p * 38. + 3.) - .5) * bande(pf, 38.);
    rough = .18 + .27 * bruit(vec3(p * .9, 9.));
    vec2 fr = vec2(fract(x), fract(p.y / .77)); float ex = min(fr.x, 1. - fr.x) * 1.15, ey = min(fr.y, 1. - fr.y) * .77, d = min(ex, ey);
    vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
    float j = joint(d, .0015) * (1. - far);
    alb = mix(alb, alb * .3, j); rough = mix(rough, .7, j);
    vec2 rj = rainure(d, .0015, .0015);
    H = rugueux(p + cell * vec2(2.3, 4.1), pf, 24., .00012); H.x += rj.x; H.yz += rj.y * gd; bs = .8;
  } else if (uSol == 1) {                               // polished concrete: slabs of 3 m, a sawn joint, laitance
    float m = bruit(vec3(p * .5, 1.)) * .6 + bruit(vec3(p * 2.3, 2.)) * .4;
    alb = vec3(.105, .108, .115) * (.75 + .5 * m) + vec3(.012) * step(.93, bruit(vec3(p * 40., 4.))) * (1. - far);
    alb *= 1. + .12 * (bruit2(p * 170.) - .5) * bande(pf, 170.);
    rough = .28 + .27 * m;
    vec2 g = p / 3.; vec2 fr = fract(g); float ex = min(fr.x, 1. - fr.x) * 3., ey = min(fr.y, 1. - fr.y) * 3., d = min(ex, ey);
    vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
    float j = joint(d, .0015);
    alb = mix(alb, alb * .3, j * (1. - far)); rough = mix(rough, .8, j);
    vec2 rj = rainure(d, .0015, .002);
    H = rugueux(p, pf, 16., .0009); H.x += rj.x; H.yz += rj.y * gd; bs = .6;
  } else if (uSol == 2) {                               // enamelled tiles of 20 cm, each a little askew, a dark grout
    vec2 q = p / .2, cell = floor(q), f = fract(q); float t = h21(cell);
    alb = vec3(.075, .028, .02) * (.85 + .3 * t); rough = .1 + .08 * t;
    vec2 e = min(f, 1. - f) * .2; float d = min(e.x, e.y);
    vec2 gd = e.x < e.y ? vec2(f.x < .5 ? 1. : -1., 0.) : vec2(0., f.y < .5 ? 1. : -1.);
    float j = joint(d, .0012) * (1. - far);
    alb = mix(alb, vec3(.03, .025, .025), j); rough = mix(rough, .8, j);
    N = normalize(vec3((t - .5) * .03, 1., (h21(cell + 3.) - .5) * .03));
    vec2 rj = rainure(d, .0012, .0012); H.x = rj.x; H.yz = rj.y * gd; bs = .6;
  } else if (uSol == 3) {                               // oak boards 14 cm x 1.2 m, staggered, the grain
    vec2 q = vec2(p.x, p.y / .14); float row = floor(q.y), x = q.x / 1.2 + h21(vec2(row, 1.)) * 3., board = floor(x), t = h21(vec2(row, board));
    vec3 gn = bruitD(vec2(p.x * 2.5, p.y * 60.) + vec2(t * 337., t * 153.)), gl = bruitD(vec2(p.x * 1.6, p.y * 17.) + vec2(t * 211., t * 97.));
    float wg = bande(fwidth(p.y) * .5, 60.), g = .55 * gl.x + .45 * mix(.5, gn.x, wg);      // long streaks that hold from afar, a fine grain that comes with the nearness
    alb = vec3(.042, .024, .014) * (.6 + .55 * t) * (.55 + .8 * g); rough = .58 + .22 * g;
    float ey = min(fract(q.y), 1. - fract(q.y)) * .14, ex = min(fract(x), 1. - fract(x)) * 1.2;
    float j = max(joint(ey, .0012), joint(ex, .0015)) * (1. - far);
    alb = mix(alb, alb * .3, j); rough = mix(rough, .8, j);
    vec2 ra = rainure(ey, .0012, .001), rb = rainure(ex, .0015, .001);
    H.x = ra.x + rb.x + .0005 * (gn.x - .5) * wg;
    H.yz = vec2(rb.y * (fract(x) < .5 ? 1. : -1.), ra.y * (fract(q.y) < .5 ? 1. : -1.)) + .0005 * vec2(2.5, 60.) * gn.yz * wg; bs = .6;
  } else if (uSol == 4) {                               // brick 22 x 6.5 cm in running bond, a light mortar joint
    float row = floor(p.y / .075), x = p.x / .23 + mod(row, 2.) * .5; vec2 cell = vec2(floor(x), row); float t = h21(cell + 5.);
    vec2 fr = vec2(fract(x), fract(p.y / .075)); float ex = min(fr.x, 1. - fr.x) * .23, ey = min(fr.y, 1. - fr.y) * .075, d = min(ex, ey);
    vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
    float j = joint(d, .005) * (1. - far * .8);
    alb = vec3(.13, .05, .035) * (.7 + .6 * t) * (.85 + .3 * mix(.5, bruit(vec3(p * 30., t)), bande(pf, 30.))); rough = .55 + .25 * t;
    alb = mix(alb, vec3(.24, .22, .19), j); rough = mix(rough, .9, j);
    vec2 rj = rainure(d, .005, .003);
    H = rugueux(p + cell * vec2(3.7, 1.9), pf, 45., .0002); H.x += rj.x; H.yz += rj.y * gd; bs = 1.;
  } else if (uSol == 5) {                               // terrazzo: plates of 2 m, a fine joint, chips of three stones, 3 to 12 mm
    vec2 g = p / 2.; vec2 fr = fract(g); float ex = min(fr.x, 1. - fr.x) * 2., ey = min(fr.y, 1. - fr.y) * 2., d = min(ex, ey);
    vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);
    float j = joint(d, .001) * (1. - far);
    alb = vec3(.2, .19, .17) * (.9 + .2 * bruit(vec3(p * 2., 6.))); rough = .2 + .1 * bruit(vec3(p * 3., 7.));
    float chip = 0.; vec3 pierre = vec3(.3);                      // chips of two sizes (16 mm and 6.5 mm cells), each off its cell's centre by its own amount: no lattice
    for (int k = 0; k < 2; k++) {
      vec2 q = (p + float(k) * .37) / (k == 0 ? .016 : .0065), cell = floor(q), jit = (vec2(h21(cell + 4.), h21(cell + 6.)) - .5) * .6;
      float hc = h21(cell + float(k) * 31.), r = (k == 0 ? .1 : .16) + .34 * h21(cell + 9.) * h21(cell + 13.), w = h21(cell + 3.);
      float e = max(length(fwidth(q)) * .7, 1e-3);                    // the chip's edge is a pixel soft, never harder
      float c = step(.74, hc) * (1. - smoothstep(r - e, r + e, length(fract(q) - .5 - jit))) * (1. - far);
      if (c > 0.) { pierre = w < .33 ? vec3(.36, .33, .3) : w < .66 ? vec3(.07, .065, .06) : vec3(.3, .22, .17); chip = c; }
    }
    alb = mix(alb, pierre, chip);
    alb = mix(alb, alb * .3, j); rough = mix(rough, .6, j);
    vec2 rj = rainure(d, .001, .001);
    H = rugueux(p, pf, 30., .0003); H.x += rj.x; H.yz += rj.y * gd; bs = .4;
  } else if (uSol == 6) {                               // wool carpet, worn, the fibre a fine bump
    float f = mix(.5, bruit(vec3(p * 150., 6.)), bande(pf, 150.)), tufts = mix(.5, bruit(vec3(p * 38., 5.)), bande(pf, 38.));     // the pile: tufts of two or three centimetres, the fibre in them
    alb = vec3(.045, .038, .04) * (.7 + .3 * f + .35 * tufts) * (.9 + .3 * bruit(vec3(p * 3., 8.))); rough = 1.; F0 = vec3(.02);
    H = rugueux(p, pf, 36., .0016); bs = 1.;
  } else if (uSol == 7) {                               // gravel: grains of 4 to 12 mm
    vec3 na = bruitD(p * 140.), nb = bruitD(p * 55. + 17.); float wa = bande(pf, 140.), wb = bande(pf, 55.);
    float a = mix(.5, na.x, wa), b = mix(.5, nb.x, wb), c = bruit(vec3(p * 6., 1.));
    alb = vec3(.12, .108, .095) * (.55 + .7 * (.5 + 1.1 * grain(p, pf, 26.) + .6 * (a - .5))) * (.8 + .4 * c); rough = .9;
    H = rugueux(p, pf, 34., .0011);       // pebbles from three centimetres down to a few millimetres: each size comes with the nearness
    H.x += .002 * (a - .5) + .002 * (b - .5); H.yz += .002 * 140. * na.yz * wa + .002 * 55. * nb.yz * wb; bs = 1.4;
  } else {                                              // damp earth, moss in a 30 cm fringe at the walls' feet
    float a = bruit(vec3(p * 3., 2.)); vec3 nb = bruitD(p * 70.); float wb = bande(pf, 70.), b = mix(.5, nb.x, wb);
    alb = vec3(.035, .027, .021) * (.65 + .7 * a); rough = .85;
    float mousse = smoothstep(.84, .6, ao) * (.6 + .4 * bruit(vec3(p * 9., 4.)));
    alb = mix(alb, vec3(.02, .04, .015) * (.7 + .6 * b), mousse);
    H.x = .004 * (b - .5); H.yz = .004 * 70. * nb.yz * wb; bs = 1.;
  }
  alb *= 1. + .3 * usure; rough = mix(rough, rough * .6, usure);
  float mou = max(uMouille, uDisque.w * (1. - smoothstep(uDisque.z - .15, uDisque.z + .25, length(p - uDisque.xy))));
  if (mou > .001) {                                     // wet: darker, shinier; and, here and there, a ring that opens where a drop fell (never wider than 32 cm: it stays in its square metre)
    alb *= 1. - .22 * mou; rough = mix(rough, rough * .55, mou);
    vec2 cc = floor(p), q = fract(p) - (.34 + .32 * vec2(h21(cc + 1.3), h21(cc + 2.9)));
    float per = 1.2 + .9 * h21(cc + 5.5), age = fract(uT / per + h21(cc + 7.7)), R = age * .3, w = .005 + .009 * age, r = length(q);
    float ring = (1. - smoothstep(w, w * 2.4, abs(r - R))) * (1. - age) * (1. - age) * step(h21(cc + 9.7), mou * .8) * (1. - far);
    alb += ring * .11;
    N = normalize(N + vec3(q.x, 0., q.y) / max(r, 1e-3) * ring * .8);
  }
  N = bosseQ(N, vec3(1., 0., 0.), vec3(0., 0., 1.), H.yz, bs * 4. * (1. - far));
  vec3 diff, spec; eclairer(vW, N, V, rough, F0, diff, spec);
  vec3 c = alb / PI * diff * mix(1., ao, .7) + spec * mix(1., ao, .85) + alb * uAmb * (.35 + 1.3 * ciel) * ao;
  if (uReflK > 0.) {
    float ndv = max(dot(N, V), 0.);
    vec3 Fr = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - ndv, 5.);
    vec2 uv = gl_FragCoord.xy * uReflUV + N.xz * vec2(.6, -.6);
    vec3 r = textureLod(uRefl, uv, clamp(rough * uReflMax, 0., uReflMax)).rgb;
    c += r * Fr * uReflK * (1. - .5 * usure) * mix(1., ao, .5);
  }
  o = vec4(brume(c, vW), 1.);
}`;
// The sky at infinity (C3): a gradient from the horizon to the zenith, the site's nebula, its stars; drawn where nothing else is.
const CIEL_PLEIN_VS = `${V300}
layout(location = 0) in vec2 aCorner; uniform mat4 uInvVP; out vec3 vD;
void main() { vec4 w = uInvVP * vec4(aCorner, 1., 1.); vD = w.xyz / w.w; gl_Position = vec4(aCorner, 1., 1.); }`;
const CIEL_PLEIN_FS = `${V300}
${BRUIT}
uniform vec3 uEye; uniform float uT, uEtoiles, uNeb; uniform vec3 uNebA, uNebB, uNebC, uZenith, uHorizon;
uniform vec4 uSolCiel; uniform vec3 uSolCol;        // the low sun in the sky (C1): its direction and whether it is up, its colour
in vec3 vD; out vec4 o;
float fbm(vec3 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * bruit(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return v; }
void main() {
  vec3 d = normalize(vD - uEye);
  float h = clamp(d.y, 0., 1.);
  vec3 c = mix(uHorizon, uZenith, pow(h, .55)) * mix(1., .35, smoothstep(0., -.3, d.y));
  float up = smoothstep(.04, .4, d.y);
  vec3 q = vec3(d.x * 2.4 + uT * .004, d.z * 2.4, d.y * 1.3);
  float n = fbm(q * 1.4), m = fbm(q * 3.1 + n * 1.8 + 4.);
  c += (mix(uNebA, uNebB, smoothstep(.35, .75, n)) * smoothstep(.25, .8, n) * .35 + uNebC * pow(smoothstep(.55, .9, m), 3.) * .25) * uNeb * up;
  vec2 s = d.xz / max(d.y, .2) * 90.; vec2 cell = floor(s);
  float hs = h21(cell); vec2 off = vec2(h21(cell + 1.7), h21(cell + 5.1)) - .5;
  float st = smoothstep(.12, 0., length(fract(s) - .5 - off * .6)) * step(.86, hs) * (2. + 6. * h21(cell + 9.)) * (.7 + .3 * sin(uT * (1. + hs * 3.) + hs * 40.));
  c += vec3(1., .92, .96) * st * uEtoiles * up;
  if (uSolCiel.w > .5) {                                // a warm glow round the sun, a hard little disc: the sky near the horizon is brightest where the sun is
    float sd = max(dot(d, uSolCiel.xyz), 0.);
    c += uSolCol * (pow(sd, 5.) * .22 * (1. - h) + pow(sd, 60.) * .9 + smoothstep(.99992, .99998, sd) * 30.);
  }
  o = vec4(c, 1.);
}`;

// ---------- WebGL2 helpers ----------
function compiler(gl, vs, fs, nom = "?") {
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs), p = gl.createProgram();
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  const prog = { p, u: {}, ready: false, nom };
  prog.finish = () => {
    if (prog.ready) return prog;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      // What the compiler said, stage by stage (a program that does not link says it in the log of the stage that failed): kept on the
      // error, so the place can say which program broke and why (journalNuanceurs, below), not only that it did not build.
      const logs = [["vertex", gl.getShaderInfoLog(v)], ["fragment", gl.getShaderInfoLog(f)], ["link", gl.getProgramInfoLog(p)]]
        .map(([etage, log]) => ({ programme: prog.nom, etage, log: String(log || "").trim() })).filter(l => l.log);
      const e = new Error(logs.map(l => l.log).join(" | ") || "link");
      e.nuanceurs = logs.length ? logs : [{ programme: prog.nom, etage: "link", log: "(the compiler said nothing)" }];
      throw e;
    }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const info = gl.getActiveUniform(p, i); prog.u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name); }
    gl.deleteShader(v); gl.deleteShader(f);
    prog.ready = true;
    return prog;
  };
  return prog;
}
/** A vertex array over one buffer: layout = [[location, size], ...] of floats. */
function vao(gl, data, layout, usage) {
  const v = gl.createVertexArray(), b = gl.createBuffer();
  gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
  const stride = layout.reduce((s, [, n]) => s + n, 0) * 4;
  let off = 0;
  for (const [loc, n] of layout) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); off += n * 4; }
  gl.bindVertexArray(null);
  return { v, b, n: data.length / (stride / 4), octets: data.byteLength };
}
const L_SOLIDE = [[0, 3], [1, 3], [2, 3], [3, 3]], L_LIGNE = [[0, 3], [1, 4]], L_POINT = [[0, 3], [1, 4], [2, 1]], L_FAISCEAU = [[0, 3], [1, 3], [2, 4]];

/** The floor's dark, baked once: the feet of the walls (doors stay light) and of what stands; 12 texels a metre. */
function cuireSol(s, murs, obstacles) {
  const pas = 12, w = Math.max(4, Math.round((s.x1 - s.x0) * pas)), h = Math.max(4, Math.round((s.z1 - s.z0) * pas));
  const px = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = s.x0 + (i + 0.5) / w * (s.x1 - s.x0), z = s.z0 + (j + 0.5) / h * (s.z1 - s.z0);
    let ao = 1;
    for (const [x0, z0, x1, z1] of murs) {
      const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1, t = clamp(((x - x0) * dx + (z - z0) * dz) / L2, 0, 1);
      const d = Math.max(0, Math.hypot(x - x0 - dx * t, z - z0 - dz * t) - EPAISSEUR / 2);
      ao *= 1 - 0.5 * Math.exp(-d * 3.4);
    }
    for (const o of obstacles) {
      let d;
      if (o.type === "rond") d = Math.hypot(x - o.cx, z - o.cz) - o.hx;
      else { const qx = Math.abs(x - o.cx) - o.hx, qz = Math.abs(z - o.cz) - o.hz; d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); }
      ao *= d <= 0 ? 1 - o.k : 1 - o.k * Math.exp(-d * 5.2) * (1 - Math.exp(-0.6 / (d + 0.05)) * 0.15);
    }
    px[j * w + i] = Math.round(clamp(ao, 0, 1) * 255);
  }
  return { w, h, px };
}

// Why the last createLieu gave null (the page, which gets null and nothing else, asks: musee.js keeps it for the QA, which fails on it):
// { raison, message, nuanceurs: [{ programme, etage, log }] } or null. A place that built says nothing here.
let dernierEchec = null;
/** The reason the last createLieu returned null, with the compiler's own words for every program that did not build; null if it built. */
export function dernierEchecLieu() { return dernierEchec ? { ...dernierEchec, nuanceurs: dernierEchec.nuanceurs.map(n => ({ ...n })) } : null; }

/**
 * The place, or null where it cannot be drawn (no WebGL2, no colour buffer in floats, a program that does not build).
 * options = { palier (1 or 2), greffons (taken, not called), qa }.
 * What the shader compiler says of a program that does not compile or link is kept (nuanceurs: the list is in etat(), in
 * dernierEchecLieu() when the place gave null, and in the console as an error): a place that falls back must say why.
 */
export function createLieu(canvas, options = {}) {
  const opt = options || {};
  const palier = (opt.palier | 0) >= 2 ? 2 : 1;
  const nuanceurs = [];   // [{ programme, etage, log }]: the compiler's log of each program that did not build, at the start or later
  dernierEchec = null;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
  if (!gl) { dernierEchec = { raison: "webgl2", message: "no WebGL2 context", nuanceurs: [] }; return null; }
  const noterNuanceurs = (liste) => {
    for (const n of liste) {
      nuanceurs.push(n);
      try { console.error(`[musee] shader « ${n.programme} » (${n.etage}) does not build: ${n.log.slice(0, 600)}`); } catch {}
    }
  };
  // What cannot be built gives its context back at once: musee.js then draws the museum of today, on a new canvas.
  const abandon = (raison, e) => {
    const message = e && e.message ? String(e.message).slice(0, 600) : "";
    dernierEchec = { raison, message, nuanceurs: nuanceurs.map(n => ({ ...n })) };
    try { console.warn(`[musee] the place does not build here (${raison}); the museum of today takes its place.`, message.slice(0, 400)); } catch {}
    try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {}
    return null;
  };
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return abandon("float colour buffers");
  const NL = palier === 2 ? 12 : 8;
  // Two paths (D170 (d) 200): today's plan is drawn as it always was, room by room; any other plan (or `options.generique`, for the
  // tests) is read: its cells, its walls with their openings, its lamps by rules, its floors, its sky (lieu-salles.js, eclairage.js).
  const GEN = !PLAN_D_AUJOURDHUI || !!opt.generique;
  // The sky of the visit as light (C1, D170 (d) 390 to 399): one object for the place, rewritten in place by ciel(etat) (eclairage.js creerLumiereDuCiel); before the first ciel(etat)
  // the place is what it was: the blue hour's night, the lamps lit. A plan that is not today's is the only one that has a sky.
  const C = creerLumiereDuCiel();
  const ETAT_LIEU = { ...ETAT_CIEL, zenith: [...ETAT_CIEL.zenith], horizon: [...ETAT_CIEL.horizon], allume: [...ETAT_CIEL.allume, "soleil"] };
  const TEINTE_RAI = new Float64Array(3);           // what the sky's beams are tinted with (the colour of the light coming through the oculus)
  const LIEU = GEN ? analyserPlan(BAT, { cellule: palier === 2 ? 8 : 10 }) : null, CIBLES = GEN ? creerCibles(LIEU) : null;
  const ORDRE = GEN ? LIEU.cellules.map(c => c.id) : ORDRE_SALLES;
  const reglages = { definition: 1, grains: 0, flaquesDyn: 0, exposition: 1, calme: false, echelle: 0 };
  const SERIF = font("--serif") || "Georgia, serif", MONO = font("--mono") || "monospace", SANS = font("--sans") || "sans-serif";
  const teinte = name => tokenLin(name);
  const couleurLampe = c => {
    if (Array.isArray(c)) return c;
    const t = teinte(c.teinte), w = BLANCS[c.chaleur || "neutre"], k = c.blanc || 0;
    return t.map((v, i) => v * (1 - k) + w[i] * k);
  };
  // One knob for the whole place: the lamps' table is in relative strengths; PUISSANCE brings them to what the film expects.
  const PUISSANCE = 8, REBOND = 2;
  let lampes = GEN ? [] : LAMPES.map(l => ({ ...l, rgb: couleurLampe(l.couleur), I: l.I * PUISSANCE }));

  // ---------- Per room: its matter, its glass, its lamps ----------
  const lots = Object.fromEntries(ORDRE.map(id => GEN
    ? [id, { ...CIBLES.parCellule.get(id), id, s: LIEU.parCellule.get(id), H: LIEU.parCellule.get(id).H, salleId: LIEU.parCellule.get(id).salle }]
    : [id, { opaque: [], verre: [], id, s: SALLES.find(s => s.id === id), H: hauteur(id) }]));
  const lignes = [], points = [], faisceaux = [], faisceauxCiel = [];
  const signs = [], images = [];
  const point = (x, y, z, c, a, s) => points.push(x, y, z, c[0], c[1], c[2], a, s);
  const sign = (texts, center, right, h, col, k, more = {}) => signs.push({ lines: texts, center, right, h, col, k, ...more });
  const surMur = (texts, x, y, z, nx, nz, h, col, k, more) => sign(texts, [x + nx * 0.02, y, z + nz * 0.02], [nz, 0, -nx], h, col, k, more);
  const sous = (t, size = 22) => ({ text: t, family: MONO, size, weight: 500, spacing: "4px", alpha: 0.75 });
  const titre = (t, size = 96) => ({ text: t, family: SERIF, size });

  const OCULUS = { x: 0, z: -11, r: 3.0 };
  const ciel = [];
  if (!GEN) {
  // ---------- Walls: each room's own faces (the walls on its outline, cut to its extent: eclairage.js MURS_DE), as high as
  // the room. A long wall between two rooms of different heights is two faces, each of its room. ----------
  const faceSalle = (x, z) => salleDe(x, z);
  for (const id of ORDRE) {
    const { s, H } = lots[id], t = EPAISSEUR / 2;
    for (const [x0, z0, x1, z1] of MURS_DE[id]) {
      const n = z0 === z1 ? [0, 0, Math.abs(z0 - s.z0) < 1e-6 ? 1 : -1] : [Math.abs(x0 - s.x0) < 1e-6 ? 1 : -1, 0, 0];
      const ox = n[0] * t, oz = n[2] * t;
      Q(lots[id].opaque, [x0 + ox, 0, z0 + oz], [x1 + ox, 0, z1 + oz], [x1 + ox, H, z1 + oz], [x0 + ox, H, z0 + oz], n, MUR);
    }
  }
  // Doors: their jambs and soffit (the hall's), the wall over them on each side, and a strip of the room's hue in the reveal.
  for (const p of PORTES) {
    const room = SALLES.find(s => s.id === p.vers), col = teinte(room.teinte);
    const L = Math.hypot(p.x1 - p.x0, p.z1 - p.z0), ux = (p.x1 - p.x0) / L, uz = (p.z1 - p.z0) / L, nx = -uz, nz = ux, t = EPAISSEUR / 2;
    const hall = lots.hall.opaque;
    for (const [px, pz, sgn] of [[p.x0, p.z0, 1], [p.x1, p.z1, -1]]) {
      const a = [px - nx * t, pz - nz * t], b = [px + nx * t, pz + nz * t];
      Q(hall, [b[0], 0, b[1]], [a[0], 0, a[1]], [a[0], PORTE_HAUT, a[1]], [b[0], PORTE_HAUT, b[1]], [ux * sgn, 0, uz * sgn], MUR);
      // The strip: a light along the middle of the jamb.
      const cx = px + ux * sgn * 0.004, cz = pz + uz * sgn * 0.004;
      Q(hall, [cx - nx * 0.012, 0.02, cz - nz * 0.012], [cx + nx * 0.012, 0.02, cz + nz * 0.012], [cx + nx * 0.012, PORTE_HAUT - 0.02, cz + nz * 0.012], [cx - nx * 0.012, PORTE_HAUT - 0.02, cz - nz * 0.012], [ux * sgn, 0, uz * sgn], lumiere(col, 2.6));
    }
    const A = [p.x0 - nx * t, p.z0 - nz * t], Bq = [p.x1 - nx * t, p.z1 - nz * t], C = [p.x1 + nx * t, p.z1 + nz * t], D = [p.x0 + nx * t, p.z0 + nz * t];
    Q(hall, [A[0], PORTE_HAUT, A[1]], [D[0], PORTE_HAUT, D[1]], [C[0], PORTE_HAUT, C[1]], [Bq[0], PORTE_HAUT, Bq[1]], [0, -1, 0], MUR);
    const mid = [(p.x0 + p.x1) / 2, PORTE_HAUT - 0.004, (p.z0 + p.z1) / 2];
    Q(hall, [mid[0] - ux * L / 2 - nx * 0.012, mid[1], mid[2] - uz * L / 2 - nz * 0.012], [mid[0] + ux * L / 2 - nx * 0.012, mid[1], mid[2] + uz * L / 2 - nz * 0.012],
      [mid[0] + ux * L / 2 + nx * 0.012, mid[1], mid[2] + uz * L / 2 + nz * 0.012], [mid[0] - ux * L / 2 + nx * 0.012, mid[1], mid[2] - uz * L / 2 + nz * 0.012], [0, -1, 0], lumiere(col, 2.6));
    for (const s of [1, -1]) {
      const mx = (p.x0 + p.x1) / 2 + nx * s * 0.6, mz = (p.z0 + p.z1) / 2 + nz * s * 0.6, salle = faceSalle(mx, mz);
      if (!salle) continue;
      const H = hauteur(salle.id), ox = nx * s * t, oz = nz * s * t, a = [p.x0 + ox, p.z0 + oz], b = [p.x1 + ox, p.z1 + oz];
      Q(lots[salle.id].opaque, [a[0], PORTE_HAUT, a[1]], [b[0], PORTE_HAUT, b[1]], [b[0], H, b[1]], [a[0], H, a[1]], [nx * s, 0, nz * s], MUR);
    }
  }
  // Ceilings, at each room's height; Aether's has its oculus (a hole the drawing cuts, a shaft, the night above).
  for (const id of ORDRE) {
    const { s, H } = lots[id];
    Q(lots[id].opaque, [s.x0, H, s.z1], [s.x1, H, s.z1], [s.x1, H, s.z0], [s.x0, H, s.z0], [0, -1, 0], PLAFOND);
  }
  CYL(lots.aether.opaque, OCULUS.x, OCULUS.z, OCULUS.r, hauteur("aether"), hauteur("aether") + 0.6, MUR, 64, true, false);
  Q(ciel, [OCULUS.x - OCULUS.r, hauteur("aether") + 0.6, OCULUS.z + OCULUS.r], [OCULUS.x + OCULUS.r, hauteur("aether") + 0.6, OCULUS.z + OCULUS.r],
    [OCULUS.x + OCULUS.r, hauteur("aether") + 0.6, OCULUS.z - OCULUS.r], [OCULUS.x - OCULUS.r, hauteur("aether") + 0.6, OCULUS.z - OCULUS.r], [0, -1, 0], LAQUE);

  }

  // ---------- The lamps one sees: a can on its track, a disc in the ceiling, a shade on its cord ----------
  if (!GEN) for (const l of lampes) {
    const L = lots[l.salle], H = L.H, [x, y, z] = l.p, d = l.dir || [0, -1, 0];
    if (l.appareil === "rail") {
      const ax = [d[0] * 0.09, d[1] * 0.09, d[2] * 0.09];
      const ref = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
      let u = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu * 0.045);
      const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]].map(v => v / 0.045 * 0.045);
      O(L.opaque, [x - d[0] * 0.09, y - d[1] * 0.09, z - d[2] * 0.09], u, w, ax, NOIR);
      DISQUE(L.opaque, [x + d[0] * 0.002, y + d[1] * 0.002, z + d[2] * 0.002], d, 0.034, lumiere(l.rgb, 9));
      B(L.opaque, x - 0.012, y, z - 0.012, x + 0.012, H, z + 0.012, NOIR, "bas");
      B(L.opaque, x - 0.45, H - 0.035, z - 0.022, x + 0.45, H, z + 0.022, NOIR, "haut");
    } else if (l.appareil === "encastre") {
      const grand = l.id === "hall-grand";
      if (grand) {
        // The hall's great light: a ceiling of light, 6 by 4 metres, a diffuser in 6 x 4 cells between black mullions,
        // brighter at its heart; its black frame.
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
          const cx0 = x - 3 + i + 0.025, cz0 = z - 2 + j + 0.025, r2 = ((i - 2.5) / 3) ** 2 + ((j - 1.5) / 2) ** 2;
          Q(L.opaque, [cx0, H - 0.012, cz0 + 0.95], [cx0 + 0.95, H - 0.012, cz0 + 0.95], [cx0 + 0.95, H - 0.012, cz0], [cx0, H - 0.012, cz0], [0, -1, 0], lumiere(l.rgb, 0.42 * (1 - 0.3 * r2)));
        }
        for (let i = 1; i < 6; i++) B(L.opaque, x - 3 + i - 0.025, H - 0.05, z - 2, x - 3 + i + 0.025, H, z + 2, NOIR, "haut");
        for (let j = 1; j < 4; j++) B(L.opaque, x - 3, H - 0.05, z - 2 + j - 0.025, x + 3, H, z - 2 + j + 0.025, NOIR, "haut");
        for (const [a, b, c2, e] of [[x - 3.08, z - 2.08, x + 3.08, z - 2], [x - 3.08, z + 2, x + 3.08, z + 2.08], [x - 3.08, z - 2, x - 3, z + 2], [x + 3, z - 2, x + 3.08, z + 2]]) B(L.opaque, a, H - 0.06, b, c2, H, e, NOIR, "haut");
      } else {
        DISQUE(L.opaque, [x, H - 0.004, z], [0, -1, 0], 0.11, NOIR, 24);
        DISQUE(L.opaque, [x, H - 0.006, z], [0, -1, 0], 0.07, lumiere(l.rgb, 7), 24);
      }
    } else if (l.appareil === "suspension") {
      // A shade: black outside, its light inside; its cord up to the ceiling.
      CYL(L.opaque, x, z, 0.17, y + 0.02, y + 0.17, NOIR, 32, false, true);
      CYL(L.opaque, x, z, 0.165, y + 0.02, y + 0.165, lumiere(l.rgb, 1.6), 32, true, false);
      DISQUE(L.opaque, [x, y + 0.06, z], [0, -1, 0], 0.07, lumiere(l.rgb, 14), 20);
      B(L.opaque, x - 0.004, y + 0.17, z - 0.004, x + 0.004, H, z + 0.004, NOIR, "bas");
    }
    // The beam in the air (tier 2): the oculus's column of night and the narrow spots.
    if (palier === 2 && l.type === "spot" && (l.bord <= 20 || l.id === "oculus")) faisceau(l);
  }
  function faisceau(l) {
    const d = l.dir, [x, y, z] = l.p, ta = Math.tan(l.bord * Math.PI / 180) * 0.8;
    const lon = Math.min(l.portee * 0.85, d[1] < -0.05 ? (y - 0.02) / -d[1] : l.portee * 0.6);
    const ref = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    let u = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const lu = Math.hypot(...u); u = u.map(v => v / lu);
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const oc = l.id === "oculus" || !!l.rayon, k = Math.min(1.6, l.I / PUISSANCE / 40) * (oc ? 1.3 : 1), seg = 28, r0 = oc ? (l.rayon || OCULUS.r) * 0.95 : 0.03, ev = oc ? 0.06 : ta;
    const at = (ang, t) => { const r = r0 + lon * ev * t; const c = Math.cos(ang) * r, s = Math.sin(ang) * r; return [x + d[0] * lon * t + u[0] * c + w[0] * s, y + d[1] * lon * t + u[1] * c + w[1] * s, z + d[2] * lon * t + u[2] * c + w[2] * s]; };
    const nrm = ang => [u[0] * Math.cos(ang) + w[0] * Math.sin(ang), u[1] * Math.cos(ang) + w[1] * Math.sin(ang), u[2] * Math.cos(ang) + w[2] * Math.sin(ang)];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * TAU, b = (i + 1) / seg * TAU, n = nrm((a + b) / 2);
      let v = [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]];
      if (!face(at(a, 0), at(b, 0), at(b, 1), n)) v = [[a, 0], [b, 1], [b, 0], [a, 0], [a, 1], [b, 1]];
      for (const [ang, t] of v) { const p = at(ang, t), nn = nrm(ang), c = l.ciel ? [k, k, k] : [l.rgb[0] * k, l.rgb[1] * k, l.rgb[2] * k]; (l.ciel ? faisceauxCiel : faisceaux).push(p[0], p[1], p[2], nn[0], nn[1], nn[2], c[0], c[1], c[2], t); }   // (a sky beam is white: the sky's colour tints it at each frame, uTeinte)
    }
  }

  // ---------- Aether: the map on its plinth, the showcases, the panels ----------
  const gold = teinte("--acc-aether"), accent = teinte("--accent"), sakura = teinte("--sakura");
  const ecritureLin = teinte("--acc-writing"), jeuxLin = teinte("--acc-games");
  const NEB = [teinte("--acc-worlds"), teinte("--accent"), teinte("--acc-aether")];
  const mapAt = n => [(n.x - 500) / 1000 * 4.2, n.kind === "core" ? 1.62 : 1.24 + (n.kind === "inscrit" ? -0.08 : 0), -11 + (n.y - 300) / 660 * 2.8];
  const nodeColor = kind => teinte({ core: "--acc-aether", noyau: "--acc-writing", code: "--acc-dev", future: "--acc-worlds-text", vision: "--acc-worlds-text", inscrit: "--dim" }[kind] || "--paper");
  const nodes = new Map(CARTE.noeuds.map(n => [n.id, { ...n, at: mapAt(n), col: nodeColor(n.kind) }]));
  if (!GEN) {
  CYL(lots.aether.opaque, 0, -11, 1.35, 0, 0.94, LAQUE, 64);
  CYL(lots.aether.opaque, 0, -11, 1.35, 0.94, 0.98, LAITON, 64);
  DISQUE(lots.aether.opaque, [0, 0.981, -11], [0, 1, 0], 1.3, M([0.01, 0.009, 0.012], 0.12, 0, 0), 64);
  cercle(lignes, 0, 0.99, -11, 1.3, gold, 1.4);
  cercle(lignes, 0, 1.06, -11, 2.25, gold, 0.3);
  for (const [a, b] of CARTE.liens) {
    const A = nodes.get(a), Bn = nodes.get(b);
    ligne(lignes, A.at, Bn.at, A.id === "lumina" || Bn.id === "lumina" ? gold : A.col, 1.1);
  }
  for (const n of nodes.values()) ligne(lignes, [n.at[0], 0.99, n.at[2]], n.at, n.col, 0.3);
  for (const n of nodes.values()) {
    sign([{ text: n.id === "la-lumina" ? "LA LUMINA" : n.id === "thehive" ? "THEHIVE" : n.id.toUpperCase(), family: MONO, size: 26, weight: 500, spacing: "3px" }],
      [n.at[0], n.at[1] + (n.kind === "core" ? 0.3 : 0.17), n.at[2]], null, n.kind === "core" ? 0.11 : 0.075, n.col, 1.4, { billboard: true });
  }
  for (const o of OEUVRES) {
    if (o.type === "vitrine") {
      const L = lots[(salleDe(o.x, o.z) || SALLES[0]).id];
      const col = teinte(o.teinte), s = 0.42, [cx, cz] = o.face || [0, -11];
      const dx = cx - o.x, dz = cz - o.z, Ln = Math.hypot(dx, dz), fx = dx / Ln, fz = dz / Ln;
      const F = [fx * s, 0, fz * s], R = [fz * s, 0, -fx * s];
      O(L.opaque, [o.x, 0.46, o.z], R, [0, 0.46, 0], F, LAQUE);
      // The case: its glass, a thin dark frame at its edges, its lid with a light inside.
      O(L.verre, [o.x, 1.4875, o.z], R.map(v => v * 0.985), [0, 0.5625, 0], F.map(v => v * 0.985), M(col, 0.03, 0, 0.012));
      for (const [i, k] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ex = o.x + F[0] * i + R[0] * k, ez = o.z + F[2] * i + R[2] * k;
        B(L.opaque, ex - 0.008, 0.925, ez - 0.008, ex + 0.008, 2.05, ez + 0.008, NOIR);
      }
      O(L.opaque, [o.x, 2.07, o.z], R.map(v => v * 1.02), [0, 0.02, 0], F.map(v => v * 1.02), NOIR);
      Q(L.opaque, [o.x - R[0] * 0.8 - F[0] * 0.15, 2.049, o.z - R[2] * 0.8 - F[2] * 0.15], [o.x + R[0] * 0.8 - F[0] * 0.15, 2.049, o.z + R[2] * 0.8 - F[2] * 0.15],
        [o.x + R[0] * 0.8 + F[0] * 0.15, 2.049, o.z + R[2] * 0.8 + F[2] * 0.15], [o.x - R[0] * 0.8 + F[0] * 0.15, 2.049, o.z - R[2] * 0.8 + F[2] * 0.15], [0, -1, 0], lumiere(BLANCS.neutre, 3));
      for (const [a, b] of [[0, 0], [TAU / 4, 1]]) for (let i = 0; i < 48; i++) {
        const u = i / 48 * TAU, v = (i + 1) / 48 * TAU, r = 0.27;
        const P = t => b ? [o.x + Math.cos(t) * r * Math.cos(a), 1.48 + Math.sin(t) * r, o.z + Math.cos(t) * r * Math.sin(a)] : [o.x + Math.cos(t) * r, 1.48, o.z + Math.sin(t) * r];
        ligne(lignes, P(u), P(v), col, 0.9);
      }
      cercle(lignes, o.x, 1.48, o.z, 0.27, col, 0.5);
      point(o.x, 1.48, o.z, col, 2.6, 0.13);
      // Its name on a brass plate at the plinth's front.
      sign([{ text: o.nom, family: SERIF, size: 64 }, ...enDeux(o.sous).map(t => sous(t))], [o.x + fx * (s + 0.012), 0.6, o.z + fz * (s + 0.012)], [fz, 0, -fx], 0.3, [1, 0.97, 0.95], 0.9, { maxW: 2 * s - 0.08 });
    } else if (o.type === "panneau") {
      const L = lots[(salleDe(o.x, o.z) || SALLES[0]).id];
      const col = o.teinte ? teinte(o.teinte) : gold, half = o.l / 2, top = Math.min(3.15, L.H - 0.62);
      const ax = o.nz !== 0 ? 1 : 0, az = o.nx !== 0 ? 1 : 0;
      const cx = o.x + o.nx * 0.05, cz = o.z + o.nz * 0.05;
      const x0 = cx - ax * half, x1 = cx + ax * half, z0 = cz - az * half, z1 = cz + az * half;
      if (ax) B(L.opaque, x0, 0.85, cz - 0.03, x1, top, cz + 0.03, NOIR_MAT); else B(L.opaque, cx - 0.03, 0.85, z0, cx + 0.03, top, z1, NOIR_MAT);
      // Its face: a dark board lit from the bar above (light baked from the top down).
      const f = 0.031, fx = o.nx * f, fz = o.nz * f;
      const a = [x0 + fx, 0.85, z0 + fz], b = [x1 + fx, 0.85, z1 + fz], c = [x1 + fx, top, z1 + fz], d = [x0 + fx, top, z0 + fz];
      Qg(L.opaque, a, b, c, d, [o.nx, 0, o.nz], M([0.02, 0.019, 0.023], 0.7, 0), 0.02, 0.5);
      // The picture light: a slim black bar on two arms, its light underneath.
      const bx = o.nx * 0.16, bz = o.nz * 0.16;
      const yb = top + 0.09;
      if (ax) { B(L.opaque, x0 + 0.2, yb, cz + bz - 0.045, x1 - 0.2, yb + 0.045, cz + bz + 0.045, NOIR, "bas"); Q(L.opaque, [x0 + 0.2, yb - 0.001, cz + bz - 0.035], [x1 - 0.2, yb - 0.001, cz + bz - 0.035], [x1 - 0.2, yb - 0.001, cz + bz + 0.035], [x0 + 0.2, yb - 0.001, cz + bz + 0.035], [0, -1, 0], lumiere(BLANCS.neutre, 1.2)); }
      else { B(L.opaque, cx + bx - 0.045, yb, z0 + 0.2, cx + bx + 0.045, yb + 0.045, z1 - 0.2, NOIR, "bas"); Q(L.opaque, [cx + bx - 0.035, yb - 0.001, z0 + 0.2], [cx + bx + 0.035, yb - 0.001, z0 + 0.2], [cx + bx + 0.035, yb - 0.001, z1 - 0.2], [cx + bx - 0.035, yb - 0.001, z1 - 0.2], [0, -1, 0], lumiere(BLANCS.neutre, 1.2)); }
      ligne(lignes, ax ? [x0 + 0.2, yb - 0.003, cz + bz] : [cx + bx, yb - 0.003, z0 + 0.2], ax ? [x1 - 0.2, yb - 0.003, cz + bz] : [cx + bx, yb - 0.003, z1 - 0.2], BLANCS.neutre, 0.5);
      ligne(lignes, [x0 + fx * 1.2, 0.86, z0 + fz * 1.2], [x1 + fx * 1.2, 0.86, z1 + fz * 1.2], col, 1.0);
      ligne(lignes, [x0 + fx * 1.2, top - 1.0, z0 + fz * 1.2], [x1 + fx * 1.2, top - 1.0, z1 + fz * 1.2], col, 0.3);
      surMur([{ text: o.nom, family: SERIF, size: 72 }, sous(o.sous)], o.x + o.nx * 0.09, top - 0.53, o.z + o.nz * 0.09, o.nx, o.nz, 0.5, [1, 0.97, 0.95], 0.8);
      surMur([{ text: "REGARDER", family: MONO, size: 22, weight: 500, spacing: "5px", alpha: 0.7 }], o.x + o.nx * 0.09, 1.2, o.z + o.nz * 0.09, o.nx, o.nz, 0.1, col, 1.3);
    }
  }

  // ---------- The hall: the title over Aether's door, the hanzi; the doors' names ----------
  const haut = { haut: true };
  sign([{ text: "YOSULJIN", family: SERIF, size: 120 }, { text: "LE MUSÉE · ENTRE LES MONDES", family: MONO, size: 26, weight: 500, spacing: "6px", alpha: 0.8 }],
    [0, 4.78, 0.17], [1, 0, 0], 0.85, sakura, 1.9);
  surMur([{ text: "世界之間", family: '"Yosuljin Hanzi", serif', size: 120 }], 0, 3.0, 11.83, 0, -1, 0.5, [0.5, 0.42, 0.46], 0.55);
  for (const p of PORTES) {
    const room = SALLES.find(s => s.id === p.vers), col = teinte(room.teinte);
    const mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    const hx = Math.sign(p.hall[0] - mx), hz = Math.sign(p.hall[1] - mz), d = EPAISSEUR / 2 + 0.03, aether = room.id === "aether";
    surMur([{ text: aether ? "AETHER" : room.nom.toUpperCase(), family: SERIF, size: 96 }, sous(room.sous || "", 22)], mx + hx * d, 3.45, mz + hz * d, hx, hz, aether ? 0.62 : 0.5, col, 1.6);
    surMur([{ text: "LE HALL", family: MONO, size: 40, weight: 500, spacing: "8px" }], mx - hx * d, aether ? 3.3 : 3.04, mz - hz * d, -hx, -hz, aether ? 0.2 : 0.15, accent, 1.3);
  }
  // Each room's name, on its far wall (lower in the rooms of 3.2 m), read from the door; it fades as it rises to the top of the view.
  const jeux = teinte("--acc-games"), mondes = teinte("--acc-worlds-text"), ecriture = teinte("--acc-writing"), rouge = lineaire(token("#ff3a2a"));
  surMur([titre("AETHER", 130), sous("LUMINA ET CE QUI LA CONSTRUIT", 24)], 0, 3.62, -21.83, 0, 1, 0.78, gold, 1.5, haut);
  surMur([titre("GAME DEVELOPMENT"), sous("MES JEUX VIDÉO")], 16.83, 2.5, 3.1, -1, 0, 0.5, jeux, 1.3, haut);
  surMur([titre("MONDES"), sous("MES AUTRES PROJETS")], 16.83, 2.5, 9.6, -1, 0, 0.5, mondes, 1.3, haut);
  surMur([titre("PHOTOGRAPHIE"), sous("LA CHAMBRE NOIRE")], -16.83, 2.86, 3.1, 1, 0, 0.36, rouge, 1.6, haut);
  surMur([titre("ÉCRITURE"), sous("LA BIBLIOTHÈQUE")], -16.83, 2.9, 9.6, 1, 0, 0.4, ecriture, 1.3, haut);

  // ---------- Game Development: the desk, the screen and its page, the PC, the chair, the rug (in the floor) ----------
  {
    const J = lots.jeux.opaque, [bx0, bz0, bx1, bz1] = MEUBLES.bureau;
    B(J, bx0, 0.7, bz0, bx1, 0.74, bz1, M([0.018, 0.017, 0.02], 0.35, 0), "");
    B(J, bx0, 0, bz0, bx1, 0.7, bz0 + 0.04, NOIR); B(J, bx0, 0, bz1 - 0.04, bx1, 0.7, bz1, NOIR);
    // Under the desk, a strip of light toward the wall (it lights the floor and the wall behind).
    Q(J, [bx1 - 0.05, 0.695, bz0 + 0.1], [bx1 - 0.05, 0.695, bz1 - 0.1], [bx1 - 0.01, 0.695, bz1 - 0.1], [bx1 - 0.01, 0.695, bz0 + 0.1], [0, -1, 0], lumiere(teinte("--acc-worlds"), 3));
    B(J, 16.44, 0.94, 2.52, 16.49, 1.56, 3.68, NOIR);
    B(J, 16.5, 0.74, 3.05, 16.56, 1.0, 3.15, NOIR);
    B(J, 16.38, 0.74, 2.9, 16.62, 0.76, 3.3, NOIR);
    // Frame's page on the screen, 1024 x 576 (640 x 360 on a phone): one sits down, and the page itself opens over it.
    let ecran = ecranCanvas(SERIF, MONO, SANS, token("--acc-games"));
    { const [rw, rh] = palier === 2 ? [1024, 576] : [640, 360], r = document.createElement("canvas"); r.width = rw; r.height = rh; r.getContext("2d").drawImage(ecran, 0, 0, rw, rh); ecran = r; }
    images.push({ id: "ecran", canvas: ecran, center: [16.435, 1.25, 3.1], right: [0, 0, 1], w: 1.08, h: 0.6075, k: 1.25 });
    // The screen's own strip behind it, on the wall.
    Q(J, [16.495, 1.0, 2.62], [16.495, 1.0, 3.58], [16.495, 1.5, 3.58], [16.495, 1.5, 2.62], [1, 0, 0], lumiere(jeux, 1.1));
    // The keyboard, its keys lit from below; the mouse on its pad; two speakers.
    B(J, 15.98, 0.74, 2.82, 16.16, 0.762, 3.38, NOIR);
    for (let r = 0; r < 5; r++) Q(J, [16.0 + r * 0.032, 0.7625, 2.85], [16.0 + r * 0.032, 0.7625, 3.35], [16.018 + r * 0.032, 0.7625, 3.35], [16.018 + r * 0.032, 0.7625, 2.85], [0, 1, 0], lumiere(jeux, 0.9));
    B(J, 15.95, 0.74, 3.46, 16.3, 0.744, 3.92, TISSU);
    B(J, 16.05, 0.744, 3.62, 16.14, 0.77, 3.68, NOIR);
    for (const z of [2.3, 3.9]) { B(J, 16.48, 0.74, z - 0.07, 16.62, 0.96, z + 0.07, NOIR); Q(J, [16.479, 0.76, z + 0.06], [16.479, 0.76, z - 0.06], [16.479, 0.94, z - 0.06], [16.479, 0.94, z + 0.06], [-1, 0, 0], TISSU); }
    // The PC: a black tower, its glass side, its light inside (three fans, a strip).
    const [tx0, tz0, tx1, tz1] = MEUBLES.tour;
    B(J, tx0, 0, tz0, tx1, 0.52, tz1, NOIR, "x0");
    Q(J, [tx0 + 0.04, 0.02, tz0 + 0.01], [tx0 + 0.04, 0.02, tz1 - 0.01], [tx0 + 0.04, 0.5, tz1 - 0.01], [tx0 + 0.04, 0.5, tz0 + 0.01], [-1, 0, 0], M([0.012, 0.012, 0.016], 0.5, 0));
    for (let i = 0; i < 3; i++) DISQUE(J, [tx0 + 0.035, 0.12 + i * 0.14, (tz0 + tz1) / 2], [-1, 0, 0], 0.05, lumiere(i === 1 ? teinte("--acc-worlds") : jeux, 2.2), 20);
    Q(lots.jeux.verre, [tx0, 0.01, tz0 + 0.005], [tx0, 0.01, tz1 - 0.005], [tx0, 0.51, tz1 - 0.005], [tx0, 0.51, tz0 + 0.005], [-1, 0, 0], M(jeux, 0.03, 0, 0.02));
    // The chair: a seat and a back in black fabric, its column and its star in metal.
    const pc = OEUVRES.find(o => o.id === "pc"), cx = pc.x, cz = pc.z;
    B(J, cx - 0.24, 0.42, cz - 0.25, cx + 0.24, 0.5, cz + 0.25, TISSU, "");
    B(J, cx - 0.32, 0.5, cz - 0.24, cx - 0.24, 1.0, cz + 0.24, TISSU);
    CYL(J, cx, cz, 0.035, 0.06, 0.42, ACIER, 12);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; O(J, [cx + Math.cos(a) * 0.15, 0.04, cz + Math.sin(a) * 0.15], [Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], [0, 0.02, 0], [-Math.sin(a) * 0.022, 0, Math.cos(a) * 0.022], NOIR); }
  }

  // ---------- Mondes: the museum at 1/16 on its table, white card under its spot; Libera ----------
  {
    const Mn = lots.mondes.opaque, [tx0, tz0, tx1, tz1] = MEUBLES.table, y = MAQUETTE.y, k = MAQUETTE.echelle;
    B(Mn, tx0, y - 0.04, tz0, tx1, y - 0.02, tz1, LAQUE, "");
    B(Mn, tx0 + 0.1, 0, tz0 + 0.1, tx1 - 0.1, y - 0.04, tz1 - 0.1, NOIR_MAT);
    ligne(lignes, [tx0, y - 0.03, tz1 + 0.001], [tx1, y - 0.03, tz1 + 0.001], mondes, 0.5);
    for (const s of SALLES) {
      const [ax, az] = enMaquette(s.x0, s.z0), [bx, bz] = enMaquette(s.x1, s.z1), col = teinte(s.teinte);
      Q(Mn, [ax, y + 0.002, bz], [bx, y + 0.002, bz], [bx, y + 0.002, az], [ax, y + 0.002, az], [0, 1, 0], M(col.map(v => 0.08 + v * 0.25), 0.8, 7));
    }
    for (const [x0, z0, x1, z1] of MURS) {
      const [ax, az] = enMaquette(x0, z0), [bx, bz] = enMaquette(x1, z1), t = EPAISSEUR * k / 2;
      if (az === bz) B(Mn, Math.min(ax, bx) - t, y, az - t, Math.max(ax, bx) + t, y + 0.09, az + t, CARTON);
      else B(Mn, ax - t, y, Math.min(az, bz) - t, ax + t, y + 0.09, Math.max(az, bz) + t, CARTON);
    }
  }

  // ---------- Photographie: the bench and its trays, the safelight, the lines, the six empty frames ----------
  {
    const P = lots.photographie.opaque, [bx0, bz0, bx1, bz1] = MEUBLES.paillasse;
    B(P, bx0, 0, bz0, bx1, 0.86, bz1, NOIR_MAT);
    B(P, bx0, 0.86, bz0, bx1, 0.9, bz1, ACIER, "bas");
    const cuves = ["FIXATEUR", "ARRÊT", "RÉVÉLATEUR"];
    cuves.forEach((nom, i) => {
      const z0 = 1.35 + i * 1.3, z1 = z0 + 0.9;
      B(P, -16.62, 0.9, z0, -16.08, 0.97, z0 + 0.03, BAC); B(P, -16.62, 0.9, z1 - 0.03, -16.08, 0.97, z1, BAC);
      B(P, -16.62, 0.9, z0, -16.59, 0.97, z1, BAC); B(P, -16.11, 0.9, z0, -16.08, 0.97, z1, BAC);
      Q(P, [-16.59, 0.95, z1 - 0.03], [-16.11, 0.95, z1 - 0.03], [-16.11, 0.95, z0 + 0.03], [-16.59, 0.95, z0 + 0.03], [0, 1, 0], LIQUIDE);
      surMur([{ text: nom, family: MONO, size: 30, weight: 500, spacing: "6px" }], bx1 + 0.005, 0.72, (z0 + z1) / 2, 1, 0, 0.09, rouge, 1.0);
    });
    // The safelight: a dark box, its red glass the room's only lamp.
    B(P, -16.85, 2.3, 2.9, -16.74, 2.62, 3.3, NOIR);
    Q(P, [-16.739, 2.33, 3.27], [-16.739, 2.33, 2.93], [-16.739, 2.59, 2.93], [-16.739, 2.59, 3.27], [1, 0, 0], lumiere(rouge, 6));
    for (const z of [1.6, 3.1, 4.6]) {
      B(P, -15.6, 2.318, z - 0.003, -8.4, 2.324, z + 0.003, M([0.5, 0.5, 0.5], 0.4, 4), "bas");
      for (let x = -15.2; x < -8.6; x += 0.55) B(P, x - 0.008, 2.255, z - 0.009, x + 0.008, 2.33, z + 0.009, BOIS_PINCE);
    }
    for (const o of OEUVRES.filter(o => o.type === "cadre")) {
      const w = 1.3, h = 0.9, y0 = 1.2, y1 = y0 + h, x0 = o.x - w / 2, x1 = o.x + w / 2, z = o.z + o.nz * 0.005, n = [0, 0, o.nz];
      const face = (a0, a1, b0, b1, zz, m) => o.nz > 0 ? Q(P, [a1, b0, zz], [a0, b0, zz], [a0, b1, zz], [a1, b1, zz], n, m) : Q(P, [a0, b0, zz], [a1, b0, zz], [a1, b1, zz], [a0, b1, zz], n, m);
      // The frame (black), the mat (white card), the empty window where the print will go.
      B(P, x0 - 0.05, y0 - 0.05, Math.min(z, z + o.nz * 0.03), x1 + 0.05, y1 + 0.05, Math.max(z, z + o.nz * 0.03), NOIR);
      face(x0, x1, y0, y1, z + o.nz * 0.031, CARTON);
      face(x0 + 0.16, x1 - 0.16, y0 + 0.14, y1 - 0.14, z + o.nz * 0.032, M([0.012, 0.011, 0.012], 0.6, 0));
      Q(lots.photographie.verre, ...(o.nz > 0 ? [[x1, y0, z + o.nz * 0.04], [x0, y0, z + o.nz * 0.04], [x0, y1, z + o.nz * 0.04], [x1, y1, z + o.nz * 0.04]] : [[x0, y0, z + o.nz * 0.04], [x1, y0, z + o.nz * 0.04], [x1, y1, z + o.nz * 0.04], [x0, y1, z + o.nz * 0.04]]), n, M([1, 1, 1], 0.03, 0, 0));
      surMur([{ text: String(o.n).padStart(2, "0"), family: MONO, size: 26, weight: 500, spacing: "4px", alpha: 0.7 }, { text: o.nom, family: SERIF, size: 64 }, sous(o.sous, 20)],
        o.x, 0.82, o.z + o.nz * 0.03, 0, o.nz, 0.42, [1, 0.86, 0.82], 0.9);
    }
  }

  // ---------- Écriture: the shelves, lit underneath, empty; the lectern ----------
  const ETAGERES = [0.08, 0.5, 0.92, 1.34, 1.76, 2.18, 2.6];
  {
    const E = lots.ecriture.opaque, chaud = BLANCS.chaud;
    const rayons = (x0, z0, x1, z1, fond) => {
      const alongX = x1 - x0 > z1 - z0;
      if (fond === "x0") B(E, x0, 0, z0, x0 + 0.04, 2.66, z1, NOYER);
      if (fond === "z1") B(E, x0, 0, z1 - 0.04, x1, 2.66, z1, NOYER);
      if (fond === "z0") B(E, x0, 0, z0, x1, 2.66, z0 + 0.04, NOYER);
      const L = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 1.4));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (alongX) { const x = x0 + t * (x1 - x0); B(E, x - 0.02, 0, z0, x + 0.02, 2.66, z1, NOYER); }
        else { const z = z0 + t * (z1 - z0); B(E, x0, 0, z - 0.02, x1, 2.66, z + 0.02, NOYER); }
      }
      for (const y of ETAGERES) {
        B(E, x0, y - 0.025, z0, x1, y, z1, NOYER, "");
        if (y < 0.3 || y > 2.5) continue;
        // A strip under the front of each shelf, its warm light on the shelf below.
        const yy = y - 0.026;
        if (fond === "x0") Q(E, [x1 - 0.05, yy, z0 + 0.04], [x1 - 0.05, yy, z1 - 0.04], [x1 - 0.03, yy, z1 - 0.04], [x1 - 0.03, yy, z0 + 0.04], [0, -1, 0], lumiere(chaud, 0.7));
        if (fond === "z1") Q(E, [x0 + 0.04, yy, z0 + 0.03], [x1 - 0.04, yy, z0 + 0.03], [x1 - 0.04, yy, z0 + 0.05], [x0 + 0.04, yy, z0 + 0.05], [0, -1, 0], lumiere(chaud, 0.7));
        if (fond === "z0") Q(E, [x0 + 0.04, yy, z1 - 0.05], [x1 - 0.04, yy, z1 - 0.05], [x1 - 0.04, yy, z1 - 0.03], [x0 + 0.04, yy, z1 - 0.03], [0, -1, 0], lumiere(chaud, 0.7));
      }
    };
    rayons(...MEUBLES.rayonsO, "x0");
    rayons(...MEUBLES.rayonsS, "z1");
    rayons(...MEUBLES.rayonsN, "z0");
    const lp = OEUVRES.find(o => o.id === "pupitre"), lx = lp.x, lz = lp.z;
    B(E, lx - 0.3, 0, lz - 0.28, lx + 0.25, 0.04, lz + 0.28, NOYER);
    B(E, lx - 0.1, 0.04, lz - 0.1, lx + 0.06, 1.0, lz + 0.1, NOYER);
    const A = [lx + 0.24, 0.98, lz - 0.32], Bp = [lx + 0.24, 0.98, lz + 0.32], Cc = [lx - 0.26, 1.16, lz + 0.32], D = [lx - 0.26, 1.16, lz - 0.32];
    Q(E, A, Bp, Cc, D, [0.34, 0.94, 0], NOYER);
    Q(E, [A[0], A[1] - 0.03, A[2]], [Bp[0], Bp[1] - 0.03, Bp[2]], Bp, A, [1, 0, 0], NOYER);
  }

  }   // (end of today's hand-made place)

  // ---------- Any other plan: walls, objects, lamps, fixtures, floors (D170 (d) 201) ----------
  let objets = null, cuites = null, oculus = [], bras = null;
  if (GEN) {
    oculus = batirSalles(LIEU, BAT, CIBLES, palier).oculus;
    const modObjets = opt.objets !== undefined ? opt.objets : OBJETS;
    if (opt.objets === undefined && !OBJETS && echecObjets) noterNuanceurs([{ programme: "lieu-objets.js", etage: "load", log: echecObjets }]);
    if (modObjets && modObjets.construireObjets) {
      objets = modObjets.construireObjets({ batiment: { ...BAT, GRAPHE: BAT.GRAPHE }, lieu: LIEU, cible: CIBLES.cible, lignes, points, signes: signs, images, teinte, token, polices: { SERIF, MONO, SANS }, palier });
    }
    lampes = lampesDePlan(LIEU, objets ? objets.lampes : [], ETAT_LIEU, { palier, soleil: true });
    for (const l of lampes) { l.rgb = couleurLampe(l.couleur); l.I *= PUISSANCE; }
    bras = objets && objets.bras ? objets.bras : null;
    batirAppareils(LIEU, lampes.filter(l => !l.soir && !(l.appareil === "bras" && bras)), CIBLES);
    // The fittings of the evening's lamps (a sconce, a shade, a lamppost): drawn like the others, but each vertex that glows carries its group in its emission (100 times the
    // group, plus the emission), and the shader dims it with the group's brightness (uSoir): the lamp is dark before the click.
    for (const l of lampes) {
      if (!l.soir || !l.appareil) continue;
      const tmp = [], c = CIBLES.cible(l.p[0], l.p[2], l.salle);
      batirAppareils(LIEU, [l], { cible: () => ({ opaque: tmp, verre: [], salle: l.salle, cellule: c.cellule }) });
      for (let i = 10; i < tmp.length; i += 12) if (tmp[i] > 0) tmp[i] += 100 * l.soir;
      for (let i = 0; i < tmp.length; i++) c.opaque.push(tmp[i]);
    }
    if (palier === 2) for (const l of lampes) if (l.faisceau) faisceau(l);
    cuites = cuireSols(LIEU, BAT, objets ? objets.obstacles : []);
    // the cell each sign and each screen stands in (drawn when that cell is in view)
    for (const g of [...signs, ...images]) g.cellule = celluleEn(LIEU, g.center[0], g.center[2], g.salle).id;
  }

  // ---------- Dust in the air: seen where a lamp crosses it (its light read once, here) ----------
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lumiereEn = (x, y, z, salle) => {
    let v = 0;
    for (const l of lampes) {
      if (l.salle !== salle || l.origine === "soleil") continue;      // (the sun's shafts are the day's: the dust is placed by what shines at night too)
      const dx = x - l.p[0], dy = y - l.p[1], dz = z - l.p[2], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
      if (d > l.portee) continue;
      let a = l.I / PUISSANCE / (d2 + 0.3) * (1 - (d / l.portee) ** 4) ** 2;
      if (l.type === "spot") { const c = (dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / (d || 1), co = Math.cos(l.bord * Math.PI / 180), ci = Math.cos(l.dedans * Math.PI / 180); a *= clamp((c - co) / (ci - co), 0, 1); }
      v += a * (l.rgb[0] + l.rgb[1] + l.rgb[2]) / 3;
    }
    return v;
  };
  for (const s of SALLES) {
    const H = hauteur(s.id), n = Math.round((s.x1 - s.x0) * (s.z1 - s.z0) * (palier === 2 ? 1.2 : 0.6));
    for (let i = 0; i < n; i++) {
      const x = s.x0 + rnd() * (s.x1 - s.x0), z = s.z0 + rnd() * (s.z1 - s.z0), y = 0.2 + rnd() * (H - 0.4);
      const v = clamp(lumiereEn(x, y, z, s.id) * 0.07, 0, 2.2);
      if (v < 0.02) continue;
      const tint = (GEN ? s.ambiance === "rouge" : s.id === "photographie") ? [1, 0.15, 0.1] : [1, 0.95, 0.92];
      points.push(x, y, z, tint[0] * v, tint[1] * v, tint[2] * v, rnd(), -(0.012 + rnd() * 0.012));
    }
  }

  // ---------- GL: programs, buffers, textures ----------
  let progs;
  try {
    const nl = src => src.replace(/__NL__/g, String(NL));
    progs = {
      solide: compiler(gl, SOLIDE_VS, nl(SOLIDE_FS)), sol: compiler(gl, SOL_VS, nl(GEN ? SOL_PLAN_FS : SOL_FS)), verre: compiler(gl, SOLIDE_VS, nl(VERRE_FS)), ciel: GEN ? compiler(gl, CIEL_PLEIN_VS, CIEL_PLEIN_FS) : compiler(gl, SOLIDE_VS, CIEL_FS),
      ...(GEN ? { pluie: compiler(gl, PLUIE_VS, PLUIE_FS) } : {}),
      ligne: compiler(gl, LIGNE_VS, LIGNE_FS), point: compiler(gl, POINT_VS, POINT_FS), faisceau: compiler(gl, FAISCEAU_VS, FAISCEAU_FS),
      texte: GEN ? null : compiler(gl, TEXTE_VS, TEXTE_FS), image: compiler(gl, TEXTE_VS, IMAGE_FS), ...(GEN ? { lot: compiler(gl, TEXTE_LOT_VS, TEXTE_LOT_FS) } : {}),
      bas: compiler(gl, PLEIN_VS, BAS_FS), haut: compiler(gl, PLEIN_VS, HAUT_FS), film: compiler(gl, PLEIN_VS, FILM_FS),
    };
    // Every program is asked, not the first that fails: the log of each is kept (a program that does not link says why in its stage's log).
    let premier = null;
    for (const [nom, p] of Object.entries(progs)) {
      if (!p) continue;
      p.nom = nom;
      try { p.finish(); } catch (e) { premier ||= e; noterNuanceurs(e.nuanceurs || [{ programme: nom, etage: "link", log: String(e && e.message || e) }]); }
    }
    if (premier) return abandon("programs", premier);
  } catch (e) { if (!nuanceurs.length) noterNuanceurs([{ programme: "?", etage: "link", log: String(e && e.message || e) }]); return abandon("programs", e); }
  // ---------- What the sky moves in a lamp (C1): the class of each lamp slot, written at each ciel(etat) ----------
  const CL = { FIXE: 0, SOIR: 1, PUITS: 2, TOIT: 3, FENETRE: 4, SOLEIL: 5, SPILL: 6, FUITE: 7, BRAS: 8 };
  const boitesBati = GEN ? boitesDuBati(LIEU) : [];
  const partSoir = new Map();       // room -> the share of its own light that is the evening's (what a door spills, and a window on the gravel, follows it)
  if (GEN) {
    const poids = l => l.I * l.portee * l.portee;
    for (const s of LIEU.salles) {
      const propres = lampes.filter(l => l.salle === s.id && (l.origine === "decor" || l.origine === "objet" || l.origine === "oeuvre"));
      const tout = propres.reduce((n, l) => n + poids(l), 0), soir = propres.filter(l => l.soir).reduce((n, l) => n + poids(l), 0);
      partSoir.set(s.id, tout > 0 ? soir / tout : 0);
    }
  }
  function entreeDeLampe(l, o) {
    const e = { o, l, c: CL.FIXE, I: l.I, r: l.rgb[0] * l.I, g: l.rgb[1] * l.I, b: l.rgb[2] * l.I, grp: 0, part: 0, sx: 0, sy: 0, sz: 0, bx: l.p[0], by: l.p[1], bz: l.p[2], dx: 0, dy: -1, dz: 0 };
    if (l.dir) { e.dx = l.dir[0]; e.dy = l.dir[1]; e.dz = l.dir[2]; }
    if (l.soir) { e.c = CL.SOIR; e.grp = l.soir; }
    else if (l.ciel === "puits") e.c = CL.PUITS;
    else if (l.ciel === "toit") e.c = CL.TOIT;
    else if (l.ciel === "fenetre") e.c = CL.FENETRE;
    else if (l.origine === "soleil") { e.c = CL.SOLEIL; e.sx = l.sortie[0]; e.sy = l.sortie[1]; e.sz = l.sortie[2]; }
    else if (l.origine === "fenetre" && l.deSalle) { e.c = CL.SPILL; e.grp = SOIR_SALLES[l.deSalle] || 0; e.part = e.grp ? partSoir.get(l.deSalle) || 0 : 0; }
    else if (l.origine === "fuite" && l.deSalle) { e.c = CL.FUITE; e.grp = SOIR_SALLES[l.deSalle] || 0; e.part = e.grp ? partSoir.get(l.deSalle) || 0 : 0; }
    else if (l.appareil === "bras") e.c = CL.BRAS;
    return e;
  }
  const memoire = { octets: 0 };
  for (const id of ORDRE) {
    const L = lots[id];
    L.vOpaque = vao(gl, new Float32Array(L.opaque), L_SOLIDE); memoire.octets += L.vOpaque.octets;
    L.vVerre = L.verre.length ? vao(gl, new Float32Array(L.verre), L_SOLIDE) : null;
    L.vBras = GEN && bras && bras.cellule === id && bras.sommets.length ? vao(gl, new Float32Array(bras.sommets), L_SOLIDE) : null;   // the lamp's arm and head: drawn with a turn of their own
    L.vSol = vao(gl, new Float32Array([L.s.x0, 0, L.s.z0, L.s.x0, 0, L.s.z1, L.s.x1, 0, L.s.z1, L.s.x0, 0, L.s.z0, L.s.x1, 0, L.s.z1, L.s.x1, 0, L.s.z0]), [[0, 3]]);
    // The light of the room, once: its lamps by importance (the tier keeps the first NL - 1; one place is AlmaS's).
    const mes = (GEN ? lampes.parCellule.get(id) : lampes.filter(l => l.salle === id)).slice(0, NL - 1);
    L.n = mes.length;
    L.LP = new Float32Array(NL * 4); L.LC = new Float32Array(NL * 4); L.LD = new Float32Array(NL * 4);
    L.dyn = [];
    mes.forEach((l, i) => {
      L.LP.set([l.p[0], l.p[1], l.p[2], l.portee], i * 4);
      const co = l.type === "spot" ? Math.cos(l.bord * Math.PI / 180) : -2, ci = l.type === "spot" ? Math.cos(l.dedans * Math.PI / 180) : 1;
      L.LC.set([l.rgb[0] * l.I, l.rgb[1] * l.I, l.rgb[2] * l.I, co], i * 4);
      L.LD.set([...(l.dir || [0, -1, 0]), ci], i * 4);
      if (GEN) { const e = entreeDeLampe(l, i * 4); if (e.c !== CL.FIXE) L.dyn.push(e); }
    });
    if (GEN) {
      const S = LIEU.par.get(L.salleId), co = S.corniche, ct = co ? (co.lumiere === "ciel" ? ETAT_CIEL.horizon : co.lumiere === "rouge" ? ROUGE_INACTINIQUE : BLANCS.chaud) : [0, 0, 0];
      L.cove = [ct[0], ct[1], ct[2], co ? co.k : 0];
      L.amb = ambianteDe(S).map(v => v * REBOND);
      L.coveCiel = !!(co && co.lumiere === "ciel"); L.dehors = !!S.dehors; L.ambiance = S.ambiance;     // (the sky moves the cove "of the sky" and the open air's light)
      L.sunOn = L.dehors; L.occ = new Float32Array(24); L.occH = new Float32Array(6);
      if (L.dehors) boitesPourCellule(boitesBati, L.s, 6).forEach((b, k) => { L.occ.set([b.x0, b.z0, b.x1, b.z1], k * 4); L.occH[k] = b.h; });
      L.sol = S.solCode;
      L.K = REFLET_ACTIF ? S.reflet : 0;
      L.oculus = oculus.find(o => o.cellules.includes(id)) || null;
    } else {
      const cv = CORNICHE[id], ct = teinte(cv.teinte);
      L.cove = [ct[0], ct[1], ct[2], cv.k];
      L.amb = AMBIANTE[id].map(v => v * REBOND);
      L.sol = CODE_SOL[SOLS[id]];
    }
    const ao = GEN ? cuites.get(id) : cuireSol(L.s, MURS_DE[id], OBSTACLES[id]);
    L.ao = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, L.ao);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (GEN) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, ao.w, ao.h, 0, gl.RGB, gl.UNSIGNED_BYTE, ao.px);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ao.w, ao.h, 0, gl.RED, gl.UNSIGNED_BYTE, ao.px);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    memoire.octets += ao.w * ao.h * (GEN ? 3 : 1);
  }
  // ---------- The sky of the visit, as light: rendu.ciel(etat) and rendu.lampe(i, heure) ----------
  const lisseJS = (a, b, x) => { const k = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return k * k * (3 - 2 * k); };
  let angleBras = 0, tCiel = null;
  const aBras = GEN && lampes.some(l => l.polo);
  const soirF = new Float32Array(6).fill(1);
  const sigCiel = new Float64Array(12).fill(NaN), sigAvant = new Float64Array(12);
  /** Writes the sky's light in every lamp slot, the cove and the open air's ambient: in place, nothing made. */
  function poserLampes() {
    const soir = C.soir, dark = 1 - lisseJS(0.1, 0.8, 0.9 * C.jour + 0.35 * C.bleu), sd = C.soleilDir, sc = C.soleilCol, R0 = REGLAGE_CIEL.soleil, soleil = C.soleil > 0.0005;
    for (let n = 0; n < ORDRE.length; n++) {
      const L = lots[ORDRE[n]], LC = L.LC, LD = L.LD, LP = L.LP, dyn = L.dyn;
      for (let q = 0; q < dyn.length; q++) {
        const e = dyn[q], o = e.o;
        let r = e.r, g = e.g, b = e.b, k = 1;
        switch (e.c) {
          case CL.SOIR: k = soir[e.grp]; break;
          case CL.PUITS: r = C.puits[0] * e.I; g = C.puits[1] * e.I; b = C.puits[2] * e.I; break;
          case CL.TOIT: r = C.toit[0] * e.I; g = C.toit[1] * e.I; b = C.toit[2] * e.I; break;
          case CL.FENETRE: r = C.fenetre[0] * e.I; g = C.fenetre[1] * e.I; b = C.fenetre[2] * e.I; break;
          case CL.SPILL: k = (e.grp ? 1 - e.part + e.part * soir[e.grp] : 1) * dark; break;
          case CL.FUITE: k = e.grp ? 1 - e.part + e.part * soir[e.grp] : 1; break;
          case CL.SOLEIL: {
            const vis = soleil ? ombreDuSoleil(boitesBati, e.sx, e.sy, e.sz, sd[0], sd[1], sd[2], 0.4) : 0;
            r = sc[0] / R0 * e.I; g = sc[1] / R0 * e.I; b = sc[2] / R0 * e.I; k = vis;
            LD[o] = -sd[0]; LD[o + 1] = -sd[1]; LD[o + 2] = -sd[2];
            break;
          }
          case CL.BRAS: {                                   // the head of the lamp and its light turn about the pole
            const c = Math.cos(angleBras), sn = Math.sin(angleBras), l = e.l, px = l.polo[0], pz = l.polo[1], ddx = e.bx - px, ddz = e.bz - pz;
            LP[o] = px + ddx * c - ddz * sn; LP[o + 2] = pz + ddx * sn + ddz * c;
            LD[o] = e.dx * c - e.dz * sn; LD[o + 2] = e.dx * sn + e.dz * c;
            continue;
          }
          default: continue;
        }
        LC[o] = r * k; LC[o + 1] = g * k; LC[o + 2] = b * k;
      }
      if (L.coveCiel) { L.cove[0] = C.corniche[0]; L.cove[1] = C.corniche[1]; L.cove[2] = C.corniche[2]; }
      if (L.dehors) { L.amb[0] = C.ambiance[0]; L.amb[1] = C.ambiance[1]; L.amb[2] = C.ambiance[2]; }
    }
    TEINTE_RAI[0] = C.puits[0]; TEINTE_RAI[1] = C.puits[1]; TEINTE_RAI[2] = C.puits[2];
    for (let g = 0; g < 6; g++) soirF[g] = C.soir[g];
    for (let n = 0; n < ORDRE.length; n++) { const L = lots[ORDRE[n]]; if (L.dehors && L.sol === 7) L.K = REFLET_ACTIF && C.pluie > 0.04 ? 0.3 * C.pluie : 0; }
  }
  /**
   * The sky of the visit (the clock's state: horloge.js), as the light of the place: the sky seen, the light through the windows, the skylights and the oculus, the evening's lamps
   * (they come up over 20 s, group by group, never a flicker), the low sun on the open air and through the openings that see it, the eye's exposure. No allocation. -> whether a
   * lamp moved. `dt`: the seconds since the last call (the page's clock when left out).
   */
  function poserCiel(etat, dt) {
    if (!GEN || !etat || typeof etat !== "object") return false;
    const maintenant = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!(dt >= 0)) dt = tCiel === null ? 0 : clamp((maintenant - tCiel) / 1000, 0, 0.25);
    tCiel = maintenant;
    C.appliquer(etat); C.avancer(dt);
    sigAvant[0] = C.progres; sigAvant[1] = C.jour; sigAvant[2] = C.bleu; sigAvant[3] = C.pluie; sigAvant[4] = C.soleil; sigAvant[5] = C.soleilDir[0]; sigAvant[6] = C.soleilDir[1];
    sigAvant[7] = C.zenith[2]; sigAvant[8] = C.horizon[0]; sigAvant[9] = C.horizon[2]; sigAvant[10] = C.expo; sigAvant[11] = angleBras;
    let pareil = true;
    for (let i = 0; i < 12; i++) if (Math.abs(sigAvant[i] - sigCiel[i]) > 1e-5 || sigCiel[i] !== sigCiel[i]) { pareil = false; break; }
    if (pareil) return false;
    for (let i = 0; i < 12; i++) sigCiel[i] = sigAvant[i];
    poserLampes();
    return true;
  }
  /** The model-maker's lamp on its arm (D170 (d) 261): the hour the visitor sets turns the arm and the head about the pole. false when this plan has no such lamp or it is there already. */
  function poserLampe(i, heure) {
    if (!GEN || !aBras) return false;
    const h = Number.isFinite(heure) ? Math.min(18.6, Math.max(14, heure)) : 16.3, ang = Number.isFinite(heure) ? -((h - 16.3) / 2.3) * (35 * Math.PI / 180) : 0;
    if (ang === angleBras) return false;
    angleBras = ang;
    sigCiel[11] = NaN; poserLampes();
    return true;
  }
  poserLampes();
  // The rain's streaks (any plan): over each open-air space (a streak a square metre and a half, from 16 m down), over each skylight (from 7 m above its glass), and through the oculus
  // (down to the floor of the room under it). A seeded draw: the same rain every time.
  let vPluie = null;
  if (GEN) {
    const d = [];
    let sg = 11;
    const al = () => (sg = (sg * 16807) % 2147483647) / 2147483647;
    const zone = (x0, z0, x1, z1, yb, yh, n, disque) => {
      for (let i = 0; i < n; i++) {
        let x = x0 + al() * (x1 - x0), z = z0 + al() * (z1 - z0);
        if (disque) { const a = al() * TAU, r = Math.sqrt(al()) * disque.r; x = disque.x + Math.cos(a) * r; z = disque.z + Math.sin(a) * r; }
        const ph = al(), rg = al();
        d.push(x, z, ph, rg, yb, yh, 0, x, z, ph, rg, yb, yh, 1);
      }
    };
    for (const sl of LIEU.salles) if (sl.dehors) zone(sl.x0, sl.z0, sl.x1, sl.z1, 0, 16, Math.min(480, Math.round(sl.aire * (palier === 2 ? 0.95 : 0.65))));
    for (const ov of LIEU.ouvertures) {
      if (ov.type !== "verriere") continue;
      const sl = LIEU.par.get(ov.salle);
      if (ov.genre === "oculus") { const r = (ov.x1 - ov.x0) / 2; zone(0, 0, 0, 0, 0, sl.H + 7, Math.round(r * r * 14), { x: (ov.x0 + ov.x1) / 2, z: (ov.z0 + ov.z1) / 2, r }); }
      else zone(ov.x0, ov.z0, ov.x1, ov.z1, sl.H + 0.45, sl.H + 7, Math.min(160, Math.round(ov.aire * 2.6)));
    }
    if (d.length) vPluie = vao(gl, new Float32Array(d), [[0, 4], [1, 3]]);
  }
  const vCiel = vao(gl, new Float32Array(ciel), L_SOLIDE);
  const vLignes = vao(gl, new Float32Array(lignes), L_LIGNE);
  const vPoints = vao(gl, new Float32Array(points), L_POINT);
  const vFaisceaux = faisceaux.length ? vao(gl, new Float32Array(faisceaux), L_FAISCEAU) : null;
  const vFaisceauxCiel = faisceauxCiel.length ? vao(gl, new Float32Array(faisceauxCiel), L_FAISCEAU) : null;
  const vCoin = vao(gl, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), [[0, 2]]);
  const vPlein = vao(gl, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), [[0, 2]]);
  const vTriangle = GEN ? vao(gl, new Float32Array([-1, -1, 3, -1, -1, 3]), [[0, 2]]) : null;
  const DYN = 600, dynArr = new Float32Array(DYN * 8), vDyn = vao(gl, dynArr, L_POINT, gl.DYNAMIC_DRAW);
  const DSOL = 600, dsolArr = new Float32Array(DSOL * 12), vDsol = vao(gl, dsolArr, L_SOLIDE, gl.DYNAMIC_DRAW);
  // The site's noise (the same 256² value noise as the world of the pages: gl.js noiseTexture), made here so this module
  // needs nothing else from it.
  const bruitTex = (() => {
    let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const n = 256, a = new Uint8Array(n * n), b = new Uint8Array(n * n), px = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { a[i] = (R() * 256) | 0; b[i] = (R() * 256) | 0; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, j = ((y + 17) & 255) * n + ((x + 37) & 255); px[i * 4] = a[i]; px[i * 4 + 1] = a[j]; px[i * 4 + 2] = b[i]; px[i * 4 + 3] = b[j]; }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    memoire.octets += n * n * 4;
    return t;
  })();
  /** Half the size each way (tier 1: the signs and the screens are textures a quarter as heavy). */
  const moitie = c => { if (palier === 2 || !GEN) return c; const r = document.createElement("canvas"); r.width = Math.max(1, c.width >> 1); r.height = Math.max(1, c.height >> 1); r.getContext("2d").drawImage(c, 0, 0, r.width, r.height); return r; };
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const texture2D = (c, alpha = false) => {                                  // `alpha`: the shader reads only .a (the signs' atlases): one byte a texel
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (alpha) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, c); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    memoire.octets += Math.round(c.width * c.height * (alpha ? 1 : 4) * 4 / 3);
    return t;
  };
  // Any plan: the signs of a room are packed in an atlas and drawn together (the billboards, which turn, one by one).
  const atlas = [];
  if (GEN) {
    const L_LOT = [[0, 3], [1, 2], [2, 3], [3, 1], [4, 3], [5, 2], [6, 1]];
    for (const a of atlasDeSignes(signs.map(s => (s.billboard ? { ...s, billboard: false, salle: s.salle || "etiquettes" } : s)), { gouttiere: palier === 2 ? 32 : 64 })) {
      const data = [];
      for (const e of a.entrees) {
        const sg = signs[e.i];
        sg.w = sg.h * ((e.u1 - e.u0) * a.canvas.width) / Math.max(1, (e.v1 - e.v0) * a.canvas.height);
        if (sg.maxW && sg.w > sg.maxW) { sg.h *= sg.maxW / sg.w; sg.w = sg.maxW; }
        const r = sg.right || [1, 0, 0], nx = sg.billboard ? 0 : -r[2], nz = sg.billboard ? 0 : r[0];
        for (const [cx, cy, u, v] of [[-0.5, -0.5, e.u0, e.v1], [0.5, -0.5, e.u1, e.v1], [0.5, 0.5, e.u1, e.v0], [-0.5, -0.5, e.u0, e.v1], [0.5, 0.5, e.u1, e.v0], [-0.5, 0.5, e.u0, e.v0]])
          data.push(...(sg.billboard ? [cx * sg.w, cy * sg.h, 0] : [sg.center[0] + r[0] * cx * sg.w, sg.center[1] + cy * sg.h, sg.center[2] + r[2] * cx * sg.w]),
            u, v, sg.col[0], sg.col[1], sg.col[2], sg.k, sg.center[0], sg.center[1], sg.center[2], nx, nz, sg.billboard ? 2 : sg.haut ? 1 : 0);
        sg.enLot = true;
      }
      atlas.push({ salle: a.salle, tex: texture2D(moitie(a.canvas), true), vao: vao(gl, new Float32Array(data), L_LOT), n: data.length / 15 });
    }
  }
  for (const s of signs) {
    if (s.enLot) continue;
    const c = signCanvas(s.lines); s.w = s.h * c.width / c.height;
    if (s.maxW && s.w > s.maxW) { s.h *= s.maxW / s.w; s.w = s.maxW; }
    s.tex = texture2D(c);
  }
  for (const im of images) im.tex = texture2D(moitie(im.canvas));

  // ---------- The film's targets: the scene (multisampled, in floats), its resolved picture, the bloom's levels ----------
  // The colour is kept in floats of 4 bytes a pixel (R11F_G11F_B10F: no alpha, which the film does not need) where the card
  // renders into them, else of 8 (RGBA16F). The samples are as many as asked (4 on a computer, 2 on a phone) or as the card
  // allows for that format. The first format that makes a complete set of targets is kept for the visit.
  const FORMATS = [];
  if (gl.getExtension("EXT_color_buffer_float")) FORMATS.push({ nom: "R11F_G11F_B10F", interne: gl.R11F_G11F_B10F, format: gl.RGB, type: gl.HALF_FLOAT, octets: 4 });
  FORMATS.push({ nom: "RGBA16F", interne: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, octets: 8 });
  let fmt = FORMATS[0];
  const cibles = { w: 0, h: 0, niveaux: [], echantillons: 0 };
  function cibleTexture(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.interne, w, h, 0, fmt.format, fmt.type, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) { gl.deleteFramebuffer(fb); gl.deleteTexture(tex); return null; }
    return { tex, fb, w, h };
  }
  function libererCibles() {
    for (const k of ["ms", "image"]) if (cibles[k]) { gl.deleteFramebuffer(cibles[k].fb); if (cibles[k].tex) gl.deleteTexture(cibles[k].tex); for (const rb of cibles[k].rbs || []) gl.deleteRenderbuffer(rb); cibles[k] = null; }
    for (const n of cibles.niveaux || []) { gl.deleteFramebuffer(n.fb); gl.deleteTexture(n.tex); }
    cibles.niveaux = [];
    cibles.w = cibles.h = 0;
  }
  /** The samples the card allows for the colour format, up to the tier's. */
  function echantillonsPour(f) {
    let permis = null;
    try { permis = gl.getInternalformatParameter(gl.RENDERBUFFER, f.interne, gl.SAMPLES); } catch {}
    const max = permis && permis.length ? Math.max(...permis) : 0;
    return Math.min(palier === 2 ? 4 : 2, max, gl.getParameter(gl.MAX_SAMPLES) | 0);
  }
  function construireCibles(w, h) {
    cibles.w = w; cibles.h = h;
    cibles.image = cibleTexture(w, h);
    if (!cibles.image) return false;
    const n = echantillonsPour(fmt), rbs = [], fb = gl.createFramebuffer();
    cibles.echantillons = n;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const couleur = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, couleur);
    if (n > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt.interne, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, fmt.interne, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, couleur); rbs.push(couleur);
    const prof = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, prof);
    if (n > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, prof); rbs.push(prof);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    cibles.ms = { fb, rbs };
    if (!ok) return false;
    // Bloom: five halvings from half size (six on a computer).
    let bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    for (let i = 0; i < (palier === 2 ? 6 : 5); i++) {
      const v = cibleTexture(bw, bh);
      if (!v) break;
      cibles.niveaux.push(v);
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    }
    return true;
  }
  function faireCibles(w, h) {
    if (cibles.w === w && cibles.h === h && cibles.image) return true;
    libererCibles();
    while (!construireCibles(w, h)) {
      libererCibles();
      const i = FORMATS.indexOf(fmt);
      if (i < 0 || i + 1 >= FORMATS.length) return false;
      fmt = FORMATS[i + 1];
    }
    return true;
  }

  // A first set of targets, small: a device that announces float colour buffers and cannot render into them is told now,
  // while musee.js can still take the museum of today.
  if (!faireCibles(64, 64)) { libererCibles(); return abandon("targets"); }

  // ---------- View ----------
  const Pm = mat4.create(), Vm = mat4.create(), VP = mat4.create();
  let W = 1, H = 1, dpr = 1, scale = 1, aspect = 1, dimensionne = false, fovBase = 62;
  const eye = [0, 1.6, 0], target = [0, 1.6, -1];
  // The resolution follows the device: the picture is drawn at `echelle` of the canvas (0.6 to 1), lowered when frames come
  // late, raised again when they come early; the canvas keeps the screen's size, the film enlarges what is drawn.
  let echelle = palier === 2 ? 1 : 0.85, dernier = 0, lent = 0, vite = 0, moyenne = 16.7;
  function size(w, h) {
    W = Math.max(1, w); H = Math.max(1, h);
    dpr = Math.min(1.75, window.devicePixelRatio || 1, Math.sqrt(1.6e6 / (W * H))) * reglages.definition;
    dimensionne = true;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    aspect = W / H;
    fovBase = aspect >= 1 ? 62 : Math.min(88, 2 * Math.atan(Math.tan(31 * Math.PI / 180) / Math.max(aspect, 0.55)) * 180 / Math.PI);
    perspective(1);
  }
  function perspective(zoom) {
    mat4.perspective(Pm, fovBase * zoom * Math.PI / 180, aspect, 0.05, 90);
    scale = canvas.height * echelle * Pm[5] / 2;
  }

  // ---------- Per frame ----------
  const livre = OEUVRES.find(o => o.id === "livre"), pupitre = OEUVRES.find(o => o.id === "pupitre");
  const COUV = M([0.16, 0.03, 0.12], 0.6, 4), PAGES = M([0.78, 0.74, 0.68], 0.85, 7);
  const AIR = { dens: 0, fog: [0, 0, 0] }, TEINTES = Object.fromEntries(SALLES.map(s => [s.id, token(s.lumiere || s.teinte || "--dim")]));
  let expo = 1, tPrec = null, zoomCourant = 1;
  const dernierOeil = { y: 0, roll: 0, zoom: 1 };
  // The view being drawn: the eye's, or its image in the floor (the world mirrored under it: VP · S, the eye mirrored).
  const S = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const VPr = mat4.create(), eyeR = [0, -1.6, 0];
  let invVP = new Float32Array(16), invVPr = new Float32Array(16), voit = new Set(), voitDe = [1e9, 1e9, 1e9];
  /** The inverse of a 4 x 4 matrix (column-major), into `out`. */
  function inverser(m, out) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7], a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; det = det ? 1 / det : 0;
    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det; out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det; out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det; out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det; out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }
  const vue = { VP, eye, miroir: false, echellePoints: 1 };
  // The reflection's target: a picture in floats with its mipmaps (the floor blurs it by reading a coarser level), and a depth.
  // Half the picture's size on a computer, a third on a phone; none when the device refuses it (the floors are then matte).
  const REFLET = palier === 2 ? 2 : 3;
  const reflet = { w: 0, h: 0, tex: null, fb: null, rb: null, niveaux: 1, ok: true };
  function faireReflet(w, h) {
    if (!reflet.ok) return false;
    if (reflet.w === w && reflet.h === h && reflet.fb) return true;
    if (reflet.fb) { gl.deleteFramebuffer(reflet.fb); gl.deleteTexture(reflet.tex); gl.deleteRenderbuffer(reflet.rb); reflet.fb = null; }
    reflet.w = w; reflet.h = h; reflet.niveaux = Math.max(1, Math.floor(Math.log2(Math.max(w, h))) + 1);
    reflet.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, reflet.tex);
    gl.texStorage2D(gl.TEXTURE_2D, reflet.niveaux, fmt.interne, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    reflet.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflet.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reflet.tex, 0);
    reflet.rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, reflet.rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, reflet.rb);
    reflet.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return reflet.ok;
  }

  /** Is a room's box in view? (its eight corners against the six planes of the view being drawn) */
  function enVue(s, Hh) {
    const m = vue.VP;
    for (let p = 0; p < 6; p++) {
      const sgn = p & 1 ? -1 : 1, r = p >> 1;
      const a = m[3] + sgn * m[r], b = m[7] + sgn * m[4 + r], c = m[11] + sgn * m[8 + r], d = m[15] + sgn * m[12 + r];
      let dehors = true;
      for (let i = 0; i < 8 && dehors; i++) {
        const x = i & 1 ? s.x1 + 0.2 : s.x0 - 0.2, y = i & 2 ? Hh + 0.7 : -0.1, z = i & 4 ? s.z1 + 0.2 : s.z0 - 0.2;
        if (a * x + b * y + c * z + d >= 0) dehors = false;
      }
      if (dehors) return false;
    }
    return true;
  }
  function lumieresDeSalle(p, L, almas) {
    // AlmaS lights the room she is in (her place is the last); a room she is not in has one lamp fewer.
    let n = L.n;
    if (almas && L.n < NL && (GEN ? (salleDe(almas.x, almas.z) || SALLES[0]).id === L.salleId : (salleDe(almas.x, almas.z) === L.s || (L.id === "hall" && !salleDe(almas.x, almas.z))))) {
      L.LP.set([almas.x, almas.y, almas.z, 3.4], n * 4);
      // in the darkroom her light is the safelight's red: a white-pink glow would wash its tiles pale (B3a, D170 (d) 404)
      const cA = L.ambiance === "rouge" ? ROUGE_INACTINIQUE : sakura;
      L.LC.set([cA[0] * 0.9, cA[1] * 0.9, cA[2] * 0.9, -2], n * 4);
      L.LD.set([0, -1, 0, 2 + SOUPLESSE_ALMAS], n * 4);
      n++;
    }
    gl.uniform4fv(p.u.uLP, L.LP); gl.uniform4fv(p.u.uLC, L.LC); gl.uniform4fv(p.u.uLD, L.LD);
    gl.uniform1i(p.u.uNL, n);
    gl.uniform3f(p.u.uAmb, L.amb[0], L.amb[1], L.amb[2]);
    if (p.u.uCove) gl.uniform4f(p.u.uCove, L.cove[0], L.cove[1], L.cove[2], L.cove[3]);
    if (p.u.uH) gl.uniform1f(p.u.uH, L.H);
    if (GEN) {
      const on = L.sunOn && C.soleil > 0.0005;                 // the low sun shines on the open air's surfaces only (the shader's shade is from the buildings' volumes)
      if (p.u.uSD) gl.uniform4f(p.u.uSD, on ? C.soleilDir[0] : 0, on ? C.soleilDir[1] : 0, on ? C.soleilDir[2] : 0, on ? 1 : 0);
      if (on && p.u.uSC) { gl.uniform3f(p.u.uSC, C.soleilCol[0], C.soleilCol[1], C.soleilCol[2]); gl.uniform4fv(p.u.uOc, L.occ); gl.uniform1fv(p.u.uOh, L.occH); }
      if (p.u.uSoir) gl.uniform1fv(p.u.uSoir, soirF);
    }
  }
  function communs(p) {
    gl.uniformMatrix4fv(p.u.uVP, false, vue.VP);
    if (p.u.uEye) gl.uniform3f(p.u.uEye, vue.eye[0], vue.eye[1], vue.eye[2]);
    if (p.u.uDens) gl.uniform1f(p.u.uDens, AIR.dens);
    if (p.u.uFog) gl.uniform3f(p.u.uFog, AIR.fog[0], AIR.fog[1], AIR.fog[2]);
    if (p.u.uNoise) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bruitTex); gl.uniform1i(p.u.uNoise, 1); }
  }

  // What moves this frame (made once, drawn in the mirror and in the view): the book, the points that live.
  const book = [];
  let nBook = 0, nDyn = 0;
  function preparer(cam, etat, t, calme) {
    book.length = 0;
    const ch = Math.cos(cam.pitch);
    if (etat.livre === "etagere") {
      B(book, livre.x - 0.12, livre.y, livre.z - 0.035, livre.x + 0.07, livre.y + 0.26, livre.z + 0.035, COUV, "");
      Q(book, [livre.x + 0.071, livre.y + 0.02, livre.z + 0.03], [livre.x + 0.071, livre.y + 0.02, livre.z - 0.03], [livre.x + 0.071, livre.y + 0.24, livre.z - 0.03], [livre.x + 0.071, livre.y + 0.24, livre.z + 0.03], [1, 0, 0], lumiere(ecritureLin, 0.9 + (calme ? 0 : 0.35 * Math.sin(t * 2.4))));
    } else if (etat.livre === "pupitre") {
      const lx = pupitre.x, lz = pupitre.z;
      const p = (u, side) => [lx + 0.2 - u * 0.4, 0.995 + u * 0.144 + 0.012, lz + side * 0.27];
      const m = u => [lx + 0.2 - u * 0.4, 0.995 + u * 0.144 + 0.004, lz];
      Q(book, p(0, -1), m(0), m(1), p(1, -1), [0.3, 0.95, 0], PAGES);
      Q(book, m(0), p(0, 1), p(1, 1), m(1), [0.3, 0.95, 0], PAGES);
      const q = (u, side) => [lx + 0.215 - u * 0.43, 0.99 + u * 0.155 + 0.006, lz + side * 0.29];
      Q(book, q(0, -1), q(0, 1), q(1, 1), q(1, -1), [0.3, 0.95, 0], COUV);
    } else if (etat.livre === "main") {
      const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch);
      const f = [-sy * ch, sp, -cy * ch], r = [cy, 0, -sy], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const c = [0, 1, 2].map(i => eye[i] + f[i] * 0.5 + r[i] * 0.27 - u[i] * 0.21);
      const tilt = 0.35, ax = r.map((v, i) => (v * Math.cos(tilt) + u[i] * Math.sin(tilt)) * 0.05), ay = u.map((v, i) => (v * Math.cos(tilt) - r[i] * Math.sin(tilt)) * 0.07), az = f.map(v => v * 0.015);
      O(book, c, ax, ay, az, COUV);
      O(book, [c[0] - f[0] * 0.019, c[1] - f[1] * 0.019, c[2] - f[2] * 0.019], ax.map(v => v * 0.82), ay.map(v => v * 0.82), az.map(v => v * 0.08), lumiere(ecritureLin, 0.5));
    }
    nBook = Math.min(DSOL, book.length / 12);
    if (nBook) { dsolArr.set(book.slice(0, nBook * 12)); gl.bindBuffer(gl.ARRAY_BUFFER, vDsol.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dsolArr.subarray(0, nBook * 12)); }
    // The map's nodes breathing, AlmaS and her sparks, the way she shows, the visitor on the model.
    let n = 0;
    const put = (x, y, z, c, a, s) => { if (n >= DYN) return; const o = n * 8; dynArr[o] = x; dynArr[o + 1] = y; dynArr[o + 2] = z; dynArr[o + 3] = c[0]; dynArr[o + 4] = c[1]; dynArr[o + 5] = c[2]; dynArr[o + 6] = a; dynArr[o + 7] = s; n++; };
    for (const nd of nodes.values()) {
      const k = nd.kind === "core" ? 0.42 : 0.16, pulse = calme ? 1 : 1 + 0.12 * Math.sin(t * 1.7 + nd.x * 0.01);
      put(nd.at[0], nd.at[1], nd.at[2], nd.col, 2.2, k * 0.3 * pulse);
      put(nd.at[0], nd.at[1], nd.at[2], nd.col, 0.35, k * 0.8 * pulse);
    }
    if (etat.almas) {
      const a = etat.almas, bob = calme ? 0 : Math.sin(t * 2.1) * 0.05, glow = a.parle && !calme ? 1 + 0.25 * Math.sin(t * 9) : 1;
      put(a.x, a.y + bob, a.z, [1, 0.97, 0.98], 2.4, 0.07);
      put(a.x, a.y + bob, a.z, accent, 0.5 * glow, 0.26);
      put(a.x, a.y + bob, a.z, sakura, 0.08 * glow, 0.8);
      for (let i = 0; i < 3; i++) {
        const u = (calme ? 0 : t * 1.6) + i * TAU / 3;
        put(a.x + Math.cos(u) * 0.3, a.y + bob + Math.sin(u * 1.3) * 0.08, a.z + Math.sin(u) * 0.3, sakura, 1.2, 0.035);
      }
      const [mx, mz] = enMaquette(a.x, a.z);
      put(mx, MAQUETTE.y + 0.05, mz, accent, 2, 0.03);
    }
    if (etat.visiteur) {
      const v = etat.visiteur, [mx, mz] = enMaquette(v.x, v.z), fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const pulse = calme ? 1 : 1 + 0.3 * Math.sin(t * 5);
      put(mx, MAQUETTE.y + 0.04, mz, [1, 1, 1], 3, 0.025 * pulse);
      put(mx, MAQUETTE.y + 0.04, mz, sakura, 0.5, 0.08);
      for (let i = 1; i <= 3; i++) put(mx + fx * 0.025 * i, MAQUETTE.y + 0.04, mz + fz * 0.025 * i, [1, 1, 1], 1.4 - i * 0.35, 0.01);
    }
    if (etat.livre === "etagere") put(livre.x + 0.1, livre.y + 0.13, livre.z, ecritureLin, 0.9 + (calme ? 0 : 0.4 * Math.sin(t * 2.4)), 0.16);
    if (etat.livre === "pupitre") put(pupitre.x, 1.2, pupitre.z, [1, 0.95, 0.9], 0.25, 0.6);
    if (etat.chemin && etat.chemin.length > 1) {
      let s0 = 0;
      for (let i = 0; i + 1 < etat.chemin.length; i++) {
        const [ax, az] = etat.chemin[i], [bx, bz] = etat.chemin[i + 1], L = Math.hypot(bx - ax, bz - az);
        for (let s = (0.6 - (s0 % 0.6)) % 0.6; s < L; s += 0.6) {
          const u = s0 + s, f = calme ? 0.6 : 0.45 + 0.4 * Math.max(0, Math.sin(u * 1.4 - t * 4));
          put(ax + (bx - ax) * s / L, 0.04, az + (bz - az) * s / L, accent, f * 2, 0.07);
        }
        s0 += L;
      }
    }
    nDyn = n;
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, vDyn.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynArr.subarray(0, n * 8)); }
  }

  /**
   * Everything but the film, into the target bound: the rooms (their floor, their matter), the book, the night, the screen,
   * the signs, the glass, the light. In the mirror (vue.miroir): no floors and no beams, the faces turned (the image flips
   * them); the floors of the view read it afterwards.
   */
  function dessiner(cam, etat, t, calme, ici, w, h) {
    const miroir = vue.miroir, almas = etat.almas || null;
    gl.viewport(0, 0, w, h);
    gl.clearColor(AIR.fog[0], AIR.fog[1], AIR.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(miroir ? gl.CW : gl.CCW);
    // The rooms, the one we stand in first (what is nearer hides what is farther: the far rooms cost little).
    const estIci = L => (GEN ? L.salleId === ici.id : L.s === ici);
    const visibles = ORDRE.map(id => lots[id]).filter(L => enVue(L.s, L.H) && (!GEN || (voit.has(L.id) && (!miroir || dist2(L.s) < DIST_MIROIR2))))
      .sort((a, b) => (estIci(a) ? -1 : estIci(b) ? 1 : 0) || dist2(a.s) - dist2(b.s));
    const SP = scans ? scans.programmes() : null;                  // the scanned variants, once linked and a layer lit (scans.js)
    const ps = SP ? SP.sol : progs.sol, po = SP ? SP.solide : progs.solide;
    for (const L of visibles) {
      if (!miroir) {
        gl.useProgram(ps.p); if (SP) scans.poser(ps, GEN ? L.salleId : L.id, false); communs(ps); lumieresDeSalle(ps, L, almas);
        gl.uniform1i(ps.u.uSol, L.sol);
        gl.uniform4f(ps.u.uRect, L.s.x0, L.s.z0, L.s.x1, L.s.z1);
        if (GEN) {
          const oc = L.oculus && C.pluie > 0.01 ? L.oculus : null;
          if (ps.u.uMouille) gl.uniform1f(ps.u.uMouille, L.dehors ? C.pluie : 0);
          if (ps.u.uT) gl.uniform1f(ps.u.uT, calme ? 0 : t);
          if (ps.u.uDisque) gl.uniform4f(ps.u.uDisque, oc ? oc.x : 0, oc ? oc.z : 0, oc ? oc.r + 0.1 : 0, oc ? Math.min(1, C.pluie * 1.6) : 0);
        }
        if (!GEN) {
          if (L.id === "jeux") gl.uniform4f(ps.u.uTapis, TAPIS[0], TAPIS[1], TAPIS[2], TAPIS[3]); else gl.uniform4f(ps.u.uTapis, 0, 0, 0, 0);
          gl.uniform3f(ps.u.uLaiton, 0.58, 0.42, 0.2);
          gl.uniform3f(ps.u.uTapisCol, jeuxLin[0], jeuxLin[1], jeuxLin[2]);
        }
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.ao); gl.uniform1i(ps.u.uAO, 0);
        const r = reflet.ok && reflet.fb;
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, r ? reflet.tex : bruitTex); gl.uniform1i(ps.u.uRefl, 2);
        gl.uniform1f(ps.u.uReflK, r ? (GEN ? L.K : 1) : 0);
        gl.uniform2f(ps.u.uReflUV, 1 / w, 1 / h);
        gl.uniform1f(ps.u.uReflMax, Math.max(0, Math.min(6, reflet.niveaux - 2)));
        gl.bindVertexArray(L.vSol.v); gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      gl.useProgram(po.p); if (SP) scans.poser(po, GEN ? L.salleId : L.id, miroir); communs(po); lumieresDeSalle(po, L, almas);
      if (GEN) {
        if (po.u.uMouille) gl.uniform1f(po.u.uMouille, L.dehors ? C.pluie : 0);
        const sr = LIEU.par.get(L.salleId);
        gl.uniform4f(po.u.uRect, sr.x0, sr.z0, sr.x1, sr.z1);          // the room's walls and ceiling darken toward the room's edges, not the cell's
        gl.uniform4f(po.u.uOculus, L.oculus ? L.oculus.x : 0, L.oculus ? L.oculus.z : 0, L.oculus ? L.oculus.r : 0, L.oculus ? 1 : 0);
      } else {
        gl.uniform4f(po.u.uRect, L.s.x0, L.s.z0, L.s.x1, L.s.z1);
        gl.uniform4f(po.u.uOculus, OCULUS.x, OCULUS.z, OCULUS.r, L.id === "aether" ? 1 : 0);
      }
      if (L.vOpaque.n) { gl.bindVertexArray(L.vOpaque.v); gl.drawArrays(gl.TRIANGLES, 0, L.vOpaque.n); }
      if (L.vBras) {
        gl.uniform3f(po.u.uRot, bras.px, bras.pz, angleBras); gl.bindVertexArray(L.vBras.v); gl.drawArrays(gl.TRIANGLES, 0, L.vBras.n); gl.uniform3f(po.u.uRot, 0, 0, 0);
      }
    }
    // The book, wherever it is (lit by the room it is in).
    if (nBook) {
      const lx = etat.livre === "main" ? cam.x : livre.x, lz = etat.livre === "main" ? cam.z : livre.z;
      const L = GEN ? lots[celluleEn(LIEU, lx, lz).id] : lots[(salleDe(lx, lz) || SALLES[0]).id];
      gl.disable(gl.CULL_FACE);
      gl.useProgram(po.p); if (SP) scans.poser(po, GEN ? L.salleId : L.id, miroir); communs(po); lumieresDeSalle(po, L, almas);
      gl.uniform4f(po.u.uRect, L.s.x0, L.s.z0, L.s.x1, L.s.z1); gl.uniform4f(po.u.uOculus, 0, 0, 0, 0);
      gl.bindVertexArray(vDsol.v); gl.drawArrays(gl.TRIANGLES, 0, nBook);
    }
    gl.disable(gl.CULL_FACE);
    // The sky at infinity (any plan): drawn where nothing else is (depth 1), the same through every hole, in the mirror too.
    if (GEN) {
      gl.depthMask(false);
      const pc = progs.ciel; gl.useProgram(pc.p); communs(pc);
      gl.uniformMatrix4fv(pc.u.uInvVP, false, vue.invVP);
      gl.uniform1f(pc.u.uT, calme ? 0 : t); gl.uniform1f(pc.u.uEtoiles, C.etoiles); gl.uniform1f(pc.u.uNeb, C.nebuleuse);
      gl.uniform3f(pc.u.uZenith, C.zenith[0], C.zenith[1], C.zenith[2]); gl.uniform3f(pc.u.uHorizon, C.horizon[0], C.horizon[1], C.horizon[2]);
      gl.uniform4f(pc.u.uSolCiel, C.soleilDir[0], C.soleilDir[1], C.soleilDir[2], C.soleil > 0.0005 ? 1 : 0);
      gl.uniform3f(pc.u.uSolCol, C.soleilCol[0] / REGLAGE_CIEL.soleil, C.soleilCol[1] / REGLAGE_CIEL.soleil, C.soleilCol[2] / REGLAGE_CIEL.soleil);
      gl.uniform3f(pc.u.uNebA, NEB[0][0], NEB[0][1], NEB[0][2]); gl.uniform3f(pc.u.uNebB, NEB[1][0], NEB[1][1], NEB[1][2]); gl.uniform3f(pc.u.uNebC, NEB[2][0], NEB[2][1], NEB[2][2]);
      gl.bindVertexArray(vTriangle.v); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
    }
    // The night over Aether.
    if (!GEN && visibles.includes(lots.aether)) {
      const pc = progs.ciel; gl.useProgram(pc.p); communs(pc);
      gl.uniform1f(pc.u.uT, calme ? 0 : t);
      gl.uniform3f(pc.u.uNebA, NEB[0][0], NEB[0][1], NEB[0][2]); gl.uniform3f(pc.u.uNebB, NEB[1][0], NEB[1][1], NEB[1][2]); gl.uniform3f(pc.u.uNebC, NEB[2][0], NEB[2][1], NEB[2][2]);
      gl.bindVertexArray(vCiel.v); gl.drawArrays(gl.TRIANGLES, 0, vCiel.n);
    }
    // The screen.
    const pi = progs.image; gl.useProgram(pi.p); communs(pi);
    gl.bindVertexArray(vCoin.v);
    const vues = GEN ? new Set(visibles.map(L => L.id)) : null;          // the cells in view: a sign or a screen is drawn when its cell is
    for (const im of images) {
      if (GEN && miroir) break;                                  // (the reflection shows no screen and no text: a floor blurs them)
      if (vues && !vues.has(im.cellule)) continue;
      gl.uniform3f(pi.u.uCenter, im.center[0], im.center[1], im.center[2]); gl.uniform3f(pi.u.uRight, im.right[0], im.right[1], im.right[2]); gl.uniform3f(pi.u.uUp, 0, 1, 0);
      gl.uniform2f(pi.u.uSize, im.w, im.h); gl.uniform1f(pi.u.uK, im.k);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, im.tex); gl.uniform1i(pi.u.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    // Signs, over what is drawn, without writing depth.
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const pt = GEN ? (signs.some(s => !s.enLot) ? (progs.texte ||= (() => { const t = compiler(gl, TEXTE_VS, TEXTE_FS, "texte"); try { return t.finish(); } catch (e) { noterNuanceurs(e.nuanceurs || []); throw e; } })()) : null) : progs.texte;   // any plan: compiled at the first sign outside an atlas
    if (pt) { gl.useProgram(pt.p); communs(pt); }
    const ve = vue.eye, VPv = vue.VP, rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    if (GEN && !miroir) {
      const pl = progs.lot; gl.useProgram(pl.p); communs(pl); gl.uniform3f(pl.u.uRight, rx, 0, rz);
      const sallesVues = new Set(visibles.filter(L => dist2(L.s) < 1600).map(L => L.salleId));      // (a sign fades out at 40 m: a room farther has none to draw)
      for (const a of atlas) {
        if (!sallesVues.has(a.salle)) continue;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1i(pl.u.uTex, 0);
        gl.bindVertexArray(a.vao.v); gl.drawArrays(gl.TRIANGLES, 0, a.n);
      }
      if (pt) gl.useProgram(pt.p);
    }
    for (const s of signs) {
      if (s.enLot) continue;
      const d = Math.hypot(s.center[0] - ve[0], s.center[1] - ve[1], s.center[2] - ve[2]);
      let k = Math.exp(-AIR.dens * AIR.dens * d * d) * s.k;
      if (s.haut && !miroir) {
        const [cx, cy, cz] = s.center, y = VPv[1] * cx + VPv[5] * cy + VPv[9] * cz + VPv[13], ww = VPv[3] * cx + VPv[7] * cy + VPv[11] * cz + VPv[15];
        if (ww > 0.05) k *= Math.min(1, Math.max(0, (0.66 - y / ww) / 0.16));
      }
      if (k < 0.02 || d > 40) continue;
      if (vues && (!vues.has(s.cellule) || miroir)) continue;
      if (!s.billboard) { const nx = -s.right[2], nz = s.right[0]; if ((ve[0] - s.center[0]) * nx + (ve[2] - s.center[2]) * nz < 0) continue; }
      gl.uniform3f(pt.u.uCenter, s.center[0], s.center[1], s.center[2]);
      if (s.billboard) gl.uniform3f(pt.u.uRight, rx, 0, rz); else gl.uniform3f(pt.u.uRight, s.right[0], s.right[1], s.right[2]);
      gl.uniform3f(pt.u.uUp, 0, 1, 0); gl.uniform2f(pt.u.uSize, s.w, s.h);
      gl.uniform3f(pt.u.uCol, s.col[0], s.col[1], s.col[2]); gl.uniform1f(pt.u.uK, k);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.uniform1i(pt.u.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    // Glass, room by room, lit by its room.
    const pv = progs.verre; gl.useProgram(pv.p); communs(pv);
    for (const L of visibles) {
      if (!L.vVerre || (GEN && (miroir || (palier === 1 && dist2(L.s) > 400)))) continue;                // (no glass in the reflection; at tier 1 none beyond 20 m)
      lumieresDeSalle(pv, L, almas);
      gl.bindVertexArray(L.vVerre.v); gl.drawArrays(gl.TRIANGLES, 0, L.vVerre.n);
    }
    // Light, added: the beams (tier 2, not in the mirror), the lines, the points.
    gl.blendFunc(gl.ONE, gl.ONE);
    if ((vFaisceaux || vFaisceauxCiel) && !miroir) {
      const pf = progs.faisceau; gl.useProgram(pf.p); communs(pf);
      gl.uniform1f(pf.u.uK, 0.012);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      if (GEN) gl.uniform3f(pf.u.uTeinte, 0, 0, 0);
      if (vFaisceaux) { gl.bindVertexArray(vFaisceaux.v); gl.drawArrays(gl.TRIANGLES, 0, vFaisceaux.n); }
      if (vFaisceauxCiel) { gl.uniform3f(pf.u.uTeinte, TEINTE_RAI[0], TEINTE_RAI[1], TEINTE_RAI[2]); gl.bindVertexArray(vFaisceauxCiel.v); gl.drawArrays(gl.TRIANGLES, 0, vFaisceauxCiel.n); }
      gl.disable(gl.CULL_FACE);
    }
    const pl = progs.ligne; gl.useProgram(pl.p); communs(pl);
    gl.bindVertexArray(vLignes.v); gl.drawArrays(gl.LINES, 0, vLignes.n);
    const pp = progs.point; gl.useProgram(pp.p); communs(pp);
    gl.uniform1f(pp.u.uScale, scale * vue.echellePoints); gl.uniform1f(pp.u.uT, calme ? 0 : t);
    gl.bindVertexArray(vPoints.v); gl.drawArrays(gl.POINTS, 0, vPoints.n);
    if (nDyn) { gl.bindVertexArray(vDyn.v); gl.drawArrays(gl.POINTS, 0, nDyn); }
    if (vPluie && !miroir && C.pluie > 0.01) {
      const pr = progs.pluie; gl.useProgram(pr.p); communs(pr);
      gl.uniform1f(pr.u.uT, calme ? 0 : t); gl.uniform1f(pr.u.uPluie, C.pluie);
      const lu = clamp(0.3 * C.horizon[0] + 0.5 * C.horizon[1] + 0.2 * C.horizon[2], 0, 0.6), k = 0.04 + 0.37 * lu;
      gl.uniform3f(pr.u.uCol, 0.6 * k, 0.68 * k, 0.8 * k);
      gl.bindVertexArray(vPluie.v); gl.drawArrays(gl.LINES, 0, vPluie.n);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.frontFace(gl.CCW);
    gl.bindVertexArray(null);
  }

  // The scanned matter (scans.js, loaded after the first picture; never a reason for the place to fail). ?scans=0 on 127.0.0.1 does not even import it;
  // opt.scans === false is the tests' (they draw without a page).
  let scans = null, scansLances = false, premiereImageMs = 0;
  function lancerScans(salle) {
    scansLances = true; premiereImageMs = performance.now();
    if (opt.scans === false || typeof location !== "object" || !location) return;
    if (!GEN) return;   // the place of before has no shaders to make variants of: nothing to download, nothing to allocate (D170 (d) 430)
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]scans=0(?:&|$)/.test(location.search)) return;
    // On 127.0.0.1 the QA may hold the loading back (window.__YOSULJIN_SCANS_APRES, ms): the museum's own start is then past when the loader works, and its cost shows alone.
    const apres = typeof window === "object" && window && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? Number(window.__YOSULJIN_SCANS_APRES) || 0 : 0;
    (apres > 0 ? new Promise(r => setTimeout(r, apres)) : Promise.resolve()).then(() => import("./scans.js?v=20261103-r1")).then(m => {
      // The shaders' scanned variants (scans-nuanceur.js) are made from the place's own and linked in the background; the place draws with them once a layer is lit.
      const sub = s => s.replace(/__NL__/g, String(NL)), sh = GEN ? { solide: { vs: SOLIDE_VS, fs: sub(SOLIDE_FS) }, sol: { vs: SOL_VS, fs: sub(SOL_PLAN_FS) } } : null;
      scans = m.creerScans(gl, { palier, salle, local: /^(localhost|127\.0\.0\.1)$/.test(location.hostname), recherche: location.search, sansExtension: "lier", shaders: sh, compiler: (vs, fs, nom) => compiler(gl, vs, fs, nom), surEchec: noterNuanceurs });
    }).catch(() => {});
  }

  function frame(cam, etat) {
    const maintenant = (typeof performance !== "undefined" ? performance.now() : Date.now());
    // The resolution: a frame later than 22 ms for a second lowers it by a tenth; earlier than 15 ms for three seconds raises it.
    // The mean frame time is kept even when the QA fixes the scale (it reads it in etat()).
    const ecart = dernier ? Math.min(100, maintenant - dernier) : 0;
    if (ecart) moyenne += (ecart - moyenne) * 0.08;
    if (reglages.echelle > 0) { if (echelle !== reglages.echelle) { echelle = reglages.echelle; perspective(zoomCourant); } }
    else if (ecart) {
      if (moyenne > 22) { lent += ecart; vite = 0; if (lent > 1000 && echelle > 0.6) { echelle = Math.max(0.6, echelle - 0.1); lent = 0; perspective(zoomCourant); } }
      else if (moyenne < 15) { vite += ecart; lent = 0; if (vite > 3000 && echelle < (palier === 2 ? 1 : 0.9)) { echelle = Math.min(palier === 2 ? 1 : 0.9, echelle + 0.05); vite = 0; perspective(zoomCourant); } }
      else { lent = Math.max(0, lent - ecart); vite = 0; }
    }
    dernier = maintenant;
    const rw = Math.max(1, Math.round(canvas.width * echelle)), rh = Math.max(1, Math.round(canvas.height * echelle));
    if (!faireCibles(rw, rh)) return;
    const t = etat.t || 0, dt = tPrec === null ? 0 : clamp(t - tPrec, 0, 0.25);
    tPrec = t;
    const calme = !!(etat.calme || reglages.calme);
    // The eye adapts to the room it is in (about a second).
    const ici = salleDe(cam.x, cam.z) || SALLES[0];
    // the eye: the day lighter, the night deeper, as much as the room looks at the sky (the open air and the rooms of day fully, the lamplit ones little, the darkroom not at all)
    let kc = 0;                      // (today's plan has no sky: its exposure is what it was)
    if (GEN) { const sr = LIEU.par.get(ici.id); kc = !sr || sr.dehors || sr.ambiance === "jour" ? 1 : sr.ambiance === "mixte" ? 0.7 : sr.ambiance === "lampes" ? 0.4 : 0; }
    if (scans) scans.tick(maintenant, ici.id, echelle, moyenne);   // the scanned matter (scans.js): one upload a frame at most
    const cible = (EXPOSITION[ici.id] || 1) * reglages.exposition * (1 + (C.expo - 1) * kc);
    expo = dt ? expo + (cible - expo) * (1 - Math.exp(-dt / 0.9)) : cible;
    // The view, the camera's roll and its zoom (musee.js, corps.js).
    const zoom = cam.zoom || 1;
    if (zoom !== zoomCourant) { zoomCourant = zoom; perspective(zoom); }
    dernierOeil.y = cam.y; dernierOeil.roll = cam.roll || 0; dernierOeil.zoom = zoom;
    const ch = Math.cos(cam.pitch);
    eye[0] = cam.x; eye[1] = cam.y; eye[2] = cam.z;
    target[0] = cam.x - Math.sin(cam.yaw) * ch; target[1] = cam.y + Math.sin(cam.pitch); target[2] = cam.z - Math.cos(cam.yaw) * ch;
    mat4.lookAt(Vm, eye, target, [0, 1, 0], cam.roll || 0);
    mat4.multiply(VP, Pm, Vm);
    airEn(cam.x, cam.z, TEINTES, AIR);
    AIR.dens *= 0.5;
    for (let i = 0; i < 3; i++) { const v = AIR.fog[i]; AIR.fog[i] = (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 0.6; }
    preparer(cam, etat, t, calme);

    // ---- The floor's reflection: the world mirrored under the floor, smaller, then its mipmaps ----
    const fw = Math.max(1, Math.round(rw / REFLET)), fh = Math.max(1, Math.round(rh / REFLET));
    if (GEN) { invVP = inverser(VP, invVP); vue.invVP = invVP; }
    if (GEN && (Math.abs(cam.x - voitDe[0]) > 0.12 || Math.abs(cam.z - voitDe[1]) > 0.12 || Math.abs(cam.y - voitDe[2]) > 0.3)) { voit = cellulesVisibles(LIEU, cam.x, cam.y, cam.z); voitDe = [cam.x, cam.z, cam.y]; }
    const besoinReflet = !GEN || ORDRE.some(id => lots[id].K > 0 && voit.has(id) && enVue(lots[id].s, lots[id].H));
    if (besoinReflet && faireReflet(fw, fh)) {
      mat4.multiply(VPr, VP, S);
      if (GEN) { invVPr = inverser(VPr, invVPr); }
      eyeR[0] = eye[0]; eyeR[1] = -eye[1]; eyeR[2] = eye[2];
      vue.VP = VPr; vue.eye = eyeR; vue.miroir = true; vue.echellePoints = fh / rh; if (GEN) vue.invVP = invVPr;
      gl.bindFramebuffer(gl.FRAMEBUFFER, reflet.fb);
      dessiner(cam, etat, t, calme, ici, fw, fh);
      gl.bindTexture(gl.TEXTURE_2D, reflet.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      vue.VP = VP; vue.eye = eye; vue.miroir = false; vue.echellePoints = 1; if (GEN) vue.invVP = invVP;
    }
    // ---- The scene, into the multisampled target ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, cibles.ms.fb);
    dessiner(cam, etat, t, calme, ici, rw, rh);

    // ---- The film ----
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, cibles.ms.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, cibles.image.fb);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(vPlein.v);
    const niv = cibles.niveaux;
    const pb = progs.bas; gl.useProgram(pb.p); gl.uniform1i(pb.u.uSrc, 0);
    let src = cibles.image;
    for (let i = 0; i < niv.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, niv[i].fb); gl.viewport(0, 0, niv[i].w, niv[i].h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform2f(pb.u.uTexel, 1 / src.w, 1 / src.h); gl.uniform1f(pb.u.uPremier, i === 0 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      src = niv[i];
    }
    const ph = progs.haut; gl.useProgram(ph.p); gl.uniform1i(ph.u.uSrc, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = niv.length - 1; i > 0; i--) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, niv[i - 1].fb); gl.viewport(0, 0, niv[i - 1].w, niv[i - 1].h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, niv[i].tex);
      gl.uniform2f(ph.u.uTexel, 1 / niv[i].w, 1 / niv[i].h);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const pf = progs.film; gl.useProgram(pf.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cibles.image.tex); gl.uniform1i(pf.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, niv.length ? niv[0].tex : cibles.image.tex); gl.uniform1i(pf.u.uBloom, 1);
    gl.uniform1f(pf.u.uExpo, expo); gl.uniform1f(pf.u.uBloomK, niv.length ? 0.075 : 0);
    gl.uniform1f(pf.u.uT, calme ? 0 : t); gl.uniform1f(pf.u.uGrain, 0.012 + reglages.grains * 0.03);
    gl.uniform2f(pf.u.uRes, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    if (!scansLances) lancerScans(ici.id);
  }
  const DIST_MIROIR2 = (palier === 2 ? 14 : 6) ** 2;     // the reflection only shows what is near: a floor blurs the far away
  const dist2 = s => { const x = clamp(eye[0], s.x0, s.x1) - eye[0], z = clamp(eye[2], s.z0, s.z1) - eye[2]; return x * x + z * z; };

  function projeter(p, out) {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    if (w <= 0.05) return false;
    out[0] = (x / w * 0.5 + 0.5) * W; out[1] = (0.5 - y / w * 0.5) * H;
    return true;
  }
  /** The knobs of rendu.js: definition (0.7 to 1), grains (0 to 1), flaquesDyn (kept), exposition (0.8 to 1.3), calme; and
   *  echelle: 0 (the picture's scale follows the frame time, the default) or a fixed scale, 0.5 to 1 (the QA's captures). */
  function reglage(nom, valeur) {
    if (!Object.prototype.hasOwnProperty.call(reglages, nom)) return undefined;
    if (nom === "calme") return (reglages.calme = !!valeur);
    const v = Number(valeur);
    if (!Number.isFinite(v)) return reglages[nom];
    if (nom === "definition") { const q = Math.round(clamp(v, 0.7, 1) * 20) / 20; if (q !== reglages.definition) { reglages.definition = q; if (dimensionne) size(W, H); } }
    else if (nom === "grains") reglages.grains = clamp(v, 0, 1);
    else if (nom === "flaquesDyn") reglages.flaquesDyn = Math.round(clamp(v, 0, 3));
    else if (nom === "exposition") reglages.exposition = clamp(v, 0.8, 1.3);
    else if (nom === "echelle") reglages.echelle = v <= 0 ? 0 : clamp(v, 0.5, 1);
    return reglages[nom];
  }
  function destroy() {
    try { scans && scans.detruire(); } catch {}
    try { libererCibles(); } catch {}
    try { if (reflet.fb) { gl.deleteFramebuffer(reflet.fb); gl.deleteTexture(reflet.tex); gl.deleteRenderbuffer(reflet.rb); reflet.fb = null; } } catch {}
    try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {}
  }
  function octetsCibles() {
    const px = cibles.w * cibles.h, c = fmt.octets;
    let n = px * Math.max(1, cibles.echantillons) * (c + 4) + px * c;
    for (const v of cibles.niveaux || []) n += v.w * v.h * c;
    if (reflet.fb) n += Math.round(reflet.w * reflet.h * c * 4 / 3) + reflet.w * reflet.h * 4;
    return n;
  }
  const reglagesVue = {};
  for (const k of Object.keys(reglages)) Object.defineProperty(reglagesVue, k, { enumerable: true, get: () => reglages[k] });
  return {
    size, frame, projeter, destroy, gl, palier, greffons: {}, reglage, reglages: reglagesVue,
    /** The sky of the visit (horloge.js state) as the place's light; `dt` (seconds) only for the tests: the page's clock otherwise. Any plan but today's. */
    ciel: poserCiel,
    /** The model-maker's lamp, moved along its arm by the hour the visitor sets (rendu-plan.js has the same). */
    lampe: poserLampe,
    /** For the QA: what the compiler said of each program that did not build (empty when all did). */
    nuanceurs: () => nuanceurs.map(n => ({ ...n })),
    /** For the QA: what the place holds and what it costs. */
    etat: () => ({ palier, nuanceurs: nuanceurs.map(n => ({ ...n })), NL, echantillons: cibles.echantillons, format: fmt.nom, echelle, expo, moyenne, memoireOctets: memoire.octets, ciblesOctets: octetsCibles(), scans: scans ? scans.etat() : null, premiereImageMs, lampes: lampes.length, cellules: GEN ? ORDRE.length : 0, generique: GEN, objets: objets ? objets.compte || true : null, signes: signs.length,
      ciel: { appels: C.appels, soir: Array.from(C.soir), soleil: C.soleil, expo: C.expo, jour: C.jour, bleu: C.bleu, nuit: C.nuit, pluie: C.pluie, etoiles: C.etoiles, progres: C.progres, angleBras, zenith: Array.from(C.zenith), horizon: Array.from(C.horizon),
        lampes: GEN ? ORDRE.flatMap(id => lots[id].dyn.map(e => ({ cellule: id, id: e.l.id, classe: e.c, groupe: e.grp, part: e.part, lc: Array.from(lots[id].LC.subarray(e.o, e.o + 3)) }))) : [] },
      points: vPoints.n, faisceaux: (vFaisceaux ? vFaisceaux.n : 0) + (vFaisceauxCiel ? vFaisceauxCiel.n : 0), w: cibles.w, h: cibles.h, reflet: reflet.ok ? [reflet.w, reflet.h] : null, oeil: { ...dernierOeil } }),
  };
}
