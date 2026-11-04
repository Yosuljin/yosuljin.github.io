// The scanned matter in the place's shaders (D170 (d) 388 and 389; CONCEPTION.md 3 and CRITIQUE.md of the scans, lot C). Loaded by scans.js, after the first picture.
// The shaders of rendu-lieu.js do not change by one byte: variantes() makes two others from them by replacing anchors (code only, never a comment: a retouched
// comment must not put the scans out without a word), scans.js compiles them in the background, and the place draws with them only once a layer is lit.
// A variant that does not build leaves the museum of today (scans.js says it once). The GLSL here was compiled on the real card (outils/compiler-glsl.py of the scans).
//
// Walls and ceiling (SOLIDE_FS): the colour and the light the plan gives each face carry the scan's grain (albedoMur), the scan's normal replaces the old bump.
// Floors (SOL_PLAN_FS): the scan's colour times a gain set to the capture, its roughness, its normal. The sawn joint of the concrete and the moss at the foot of
// the walls stay the plan's own. Isotropic matters mix two grids (one turned and finer) without a seam, matters with joints keep one grid and a drifting tint.

export const SCANS = String.raw`
precision highp sampler2DArray;
uniform sampler2DArray uScA, uScN, uScO;   // albedo (SRGB8_ALPHA8), OpenGL normal (RG8), R occlusion + G roughness (RG8): one layer a matter
uniform vec4 uScM[16];   // x: 1 / tile in metres, y: albedo gain, z: roughness scale, w: strength of the relief
uniform vec4 uScC[16];   // rgb: mean albedo (linear), w: share of the scan's own colour (0: the plan's colour alone)
uniform vec4 uScR[16];   // x: mean roughness, y: mean occlusion, z: 1 isotropic (two grids), 0 with joints, w: saturation
uniform vec4 uScD[16];   // x: roughness offset, y: least roughness, z: 1 when the scan is turned by a quarter turn (its tiles or boards run the other way), w: contrast of its grain (1 or 0: as scanned; less: calmer)
uniform vec4 uScT[16];   // rgb: the colour a FLOOR layer takes (the plan's own, linear): the scan carries its grain, the w of uScC says how much of its own colour it keeps; w: the steepest slope a WALL layer may show (0: no limit)
uniform float uScF;      // 1 when the QA puts the slope limit out (?fx=-defauts, 127.0.0.1 only); 0 by default: the limit is on
uniform float uScW[16];  // the part of a layer still hidden (1 to 0 in 0.6 s when it lights; 0 by default: all is there)
uniform int uScK[16];    // by KIND of matter (0 to 14): its layer, or -1 for the procedural shader
uniform int uScSol;      // the layer of this room's floor, or -1
uniform vec4 uScV;       // x: 1 when the scans are on (0 by default), y: blur (1 sharp, 2 one more mip level), z: side of the textures (1024 or 512)
struct Scan { vec3 alb; vec2 nxy; float rug; float ao; };
// A scan at q (metres, in the surface's plane). dqx, dqy: its screen derivatives, taken outside every branch; pf: metres a pixel reaches (long axis).
Scan scanner(int L, vec2 q, vec2 dqx, vec2 dqy, float pf) {
  vec4 m = uScM[L], c = uScC[L], r = uScR[L], d = uScD[L];
  vec2 u = q * m.x, ux = dqx * m.x * uScV.y, uy = dqy * m.x * uScV.y;
  float l = float(L);
  float pe = max(min(length(dqx), length(dqy)), pf / 8.);   // the footprint anisotropy 8 resolves: the short axis of the pixel, at most 8 times finer than the long one
  vec4 a = textureGrad(uScA, vec3(u, l), ux, uy);
  vec2 n = textureGrad(uScN, vec3(u, l), ux, uy).rg * 2. - 1.;
  vec2 o = textureGrad(uScO, vec3(u, l), ux, uy).rg;
  Scan s;
  s.alb = a.rgb; s.nxy = n; s.rug = o.g; s.ao = o.r;
  if (r.z > .5) {                                     // no joints: a second grid, turned by 0.6 rad and 2.37 times finer
    const float k = 2.37, cs = .8253356, sn = .5646425;
    mat2 R = mat2(cs, sn, -sn, cs);
    vec2 v = R * u * k + vec2(.31, .77), vx = R * ux * k, vy = R * uy * k;
    vec4 a2 = textureGrad(uScA, vec3(v, l), vx, vy);
    vec2 n2 = textureGrad(uScN, vec3(v, l), vx, vy).rg * 2. - 1.;
    vec2 o2 = textureGrad(uScO, vec3(v, l), vx, vy).rg;
    float f = clamp((bruit2(q * .21 + vec2(5.3, 1.7)) - .5) * 2.2 + .5, 0., 1.) * 1.5707963;
    float wa = cos(f), wb = sin(f);                   // wa^2 + wb^2 = 1: the contrast does not fall in the middle of the mix
    s.alb = c.rgb + wa * (a.rgb - c.rgb) + wb * (a2.rgb - c.rgb);
    s.nxy = wa * n + wb * n2;
    s.rug = r.x + wa * (o.g - r.x) + wb * (o2.g - r.x);
    s.ao = r.y + wa * (o.r - r.y) + wb * (o2.r - r.y);
  } else {                                            // joints: one grid (joints are not turned), a tint that drifts slowly
    s.alb *= 1. + (bruit2(q * .37 + vec2(2.1, 8.4)) - .5) * .2 + (bruit2(q * .11 + vec2(9.2, 3.3)) - .5) * .16;
  }
  s.alb = max(s.alb, vec3(0.));
  s.alb = mix(vec3(dot(s.alb, vec3(.2126, .7152, .0722))), s.alb, r.w);
  s.nxy *= m.w * (1. - smoothstep(.006, .03, pe));    // the fine relief fades with distance (a mip's mean slope is already flat)
  float cap = uScT[L].w;                              // a flat plaster has lone texels that stand almost on edge (slope 1.4 where the grain is 0.04): dark specks. Past 0.6 of the cap the slope leans softly on the cap
  if (cap > 0. && uScF < .5) { float mg = length(s.nxy), k0 = .6 * cap, t = (mg - k0) / (cap - k0); if (t > 0.) s.nxy *= (k0 + (cap - k0) * t / (1. + t)) / mg; }
  s.rug = clamp(s.rug * m.z + d.x + .035 * log2(max(pe * m.x * uScV.z, 1.)), max(d.y, .04), 1.);   // more texels under a pixel: rougher, so no glint
  return s;
}
// A scan's normal in the surface's frame (T, B, N). v grows with B: the top of the image is -B. The map is OpenGL: G towards the top of the image.
vec3 normaleScan(vec3 N, vec3 T, vec3 B, vec2 nxy) {
  float z = sqrt(max(1. - dot(nxy, nxy), .04));
  return normalize(T * nxy.x - B * nxy.y + N * z);
}
// A wall, a ceiling or a floor: the colour of the plan (c0: the face's own for a wall, uScT for a floor) carried by the scan's grain; the w of uScC is the share of the scan's own colour.
vec3 albedoMur(vec3 c0, Scan s, int L) {
  vec3 g = s.alb / max(uScC[L].rgb, vec3(.02));                 // the scan's grain: 1 where it is its own mean
  float k = uScD[L].w;
  if (k > 0. && k < .999) g = pow(g, vec3(k));                  // a calmer grain (a ceiling's clouds) keeps its places but softens its contrast
  return mix(c0 * g, s.alb * uScM[L].y, uScC[L].w);
}
`;

/** The steepest slope (|nx, ny| after the relief's strength) the flat plasters may show: their grain is 0.04 on average but a few texels stand at 1.0 to 1.4, single dark specks (D170 (d) 630). The hall shows none at .5; the writing room's plaster, lit full on, still showed 57 specks at .5 and none at .12 (the card, D170 (d) 637). */
export const PENTE_MAX = Object.freeze({ "mur.platre-hall": .5, "mur.platre-ecriture": .12 });

const UNE_FOIS = (t, ancre, remplace, nom) => {
  const n = t.split(ancre).length - 1;
  if (n !== 1) throw new Error(`anchor « ${nom} » found ${n} times`);
  return t.replace(ancre, () => remplace);
};

/**
 * The two variants, made from the ORIGINAL shaders (SOLIDE_FS and SOL_PLAN_FS of rendu-lieu.js, as they are, __NL__ replaced or not).
 * { solide, sol }, or an error when an anchor is missing (the museum then keeps its own shaders: no scan, no loss of the place). Pure.
 */
export function variantes(solideFS, solPlanFS) {
  // The tie holes of the board-marked concrete (every 60 cm) are the plan's own mark, kept on the scan: they are the architecture, not the matter.
  const TROUS = " if (kind < 9.5) { vec2 g = fract(q / .6 + .5) - .5; float rt = length(g) * .6; float tie = 1. - smoothstep(.012, .02, rt); alb *= 1. - .7 * tie * (1. - far);" +
    " vec2 rh = rainure(max(rt - .012, 0.), .005, .004); H.x += rh.x; H.yz += rh.y * (length(g) > 1e-4 ? normalize(g) : vec2(0.)); bs = 4. * (1. - far); }";
  const mur = "alb = albedoMur(alb, S, L); rough = clamp(rough * S.rug / max(uScR[L].x, .05), .08, 1.); ao *= min(1., S.ao / max(uScR[L].y, .05)); N = normaleScan(N, Ts, Bs, S.nxy);";
  let a = String(solideFS).split("\r\n").join("\n");
  a = UNE_FOIS(a, "uniform vec4 uRect; uniform vec4 uOculus;", SCANS + "uniform vec4 uRect; uniform vec4 uOculus;", "solide: head");
  a = UNE_FOIS(a, "float pf = max(length(dFdx(vW)), length(dFdy(vW)));", "float pf = max(length(dFdx(vW)), length(dFdy(vW))); vec3 dWx = dFdx(vW), dWy = dFdy(vW);", "solide: pf");
  a = UNE_FOIS(a, "vec3 H = vec3(0.); float bs = 0.;",
    "float up = plan ? 1. : -1.;                          // a wall: the image is turned by 180 degrees, so that its top is up\n" +
    "  vec2 tN = vec2(-N.z, N.x);\n  vec2 dqx = plan ? dWx.xz : vec2(dot(dWx.xz, tN), dWx.y), dqy = plan ? dWy.xz : vec2(dot(dWy.xz, tN), dWy.y);\n" +
    "  int K = int(kind + .5), L = uScV.x > .5 ? uScK[K] : -1;\n  if (K == 2 && N.y > -.5) L = -1;                     // the top of a wall is not the ceiling\n" +
    "  if (L >= 0 && K >= 9 && dot(alb, vec3(.2126, .7152, .0722)) < .04) L = -1;   // the dark joint lines of a brick object (.03) are not the wall's brick; the darkest wall, the fence, is .05\n" +
    "  if (L >= 0 && uScW[L] > 0. && h21(gl_FragCoord.xy + 17.) < uScW[L]) L = -1;   // a layer that has just lit comes in by dither\n" +
    "  bool rot = L >= 0 && uScD[L].z > .5;                // a scan turned by a quarter turn: its image axes are the surface's, exchanged\n" +
    "  vec3 Ts = rot ? Bt * up : T * up, Bs = rot ? -T * up : Bt * up;\n" +
    "  vec2 qs = q * up, dsx = dqx * up, dsy = dqy * up;\n  if (rot) { qs = vec2(qs.y, -qs.x); dsx = vec2(dsx.y, -dsx.x); dsy = vec2(dsy.y, -dsy.x); }\n" +
    "  Scan S;\n  if (L >= 0) S = scanner(L, qs, dsx, dsy, pf);\n" +
    "  vec3 H = vec3(0.); float bs = 0.;", "solide: H");
  a = UNE_FOIS(a, "alb *= 1. + .12 * (bruit2(tourne(q, .6) * 110.) - .5) * bande(pf, 110.) + .07 * (bruit2(tourne(q, 1.1) * 23. + 7.) - .5) * bande(pf, 23.);\n    H = rugueux(q, pf, 22., .0002); bs = 4. * (1. - far);",
    "if (L >= 0) { " + mur + " } else {\n    alb *= 1. + .12 * (bruit2(tourne(q, .6) * 110.) - .5) * bande(pf, 110.) + .07 * (bruit2(tourne(q, 1.1) * 23. + 7.) - .5) * bande(pf, 23.);\n    H = rugueux(q, pf, 22., .0002); bs = 4. * (1. - far); }", "solide: plaster");
  a = UNE_FOIS(a, "alb *= .9 + .2 * bruit(P * 2.3);", "if (L >= 0) { " + mur + " } else alb *= .9 + .2 * bruit(P * 2.3);", "solide: ceiling");
  a = UNE_FOIS(a, "if (kind < 9.5) {", "if (L >= 0 && kind < 12.5) { bs = 0.; " + mur + TROUS + " }\n    else if (kind < 9.5) {", "solide: matters 9 to 12");
  let s = String(solPlanFS).split("\r\n").join("\n");
  s = UNE_FOIS(s, "uniform int uSol; uniform vec4 uRect; uniform sampler2D uAO, uRefl;", SCANS + "uniform int uSol; uniform vec4 uRect; uniform sampler2D uAO, uRefl;", "sol: head");
  s = UNE_FOIS(s, "vec3 H = vec3(0.);",
    "vec2 dpx = dFdx(p), dpy = dFdy(p);\n  int L = uScV.x > .5 ? uScSol : -1;\n  if (L >= 0 && uScW[L] > 0. && h21(gl_FragCoord.xy + 17.) < uScW[L]) L = -1;\n" +
    "  bool rot = L >= 0 && uScD[L].z > .5;\n  vec2 ps = p, dsx = dpx, dsy = dpy;\n  if (rot) { ps = vec2(ps.y, -ps.x); dsx = vec2(dsx.y, -dsx.x); dsy = vec2(dsy.y, -dsy.x); }\n" +
    "  Scan S;\n  if (L >= 0) S = scanner(L, ps, dsx, dsy, pf);\n  vec3 H = vec3(0.);", "sol: H");
  s = UNE_FOIS(s, "if (uSol == 0) {",
    "if (L >= 0) {                                         // a scan: its colour, its roughness, its relief; the sawn joints of the concrete stay the plan's\n" +
    "    alb = albedoMur(uScT[L].rgb, S, L); rough = S.rug; bs = 0.; N = rot ? normaleScan(N, vec3(0., 0., 1.), vec3(-1., 0., 0.), S.nxy) : normaleScan(N, vec3(1., 0., 0.), vec3(0., 0., 1.), S.nxy); ao *= min(1., S.ao / max(uScR[L].y, .05));\n" +
    "    if (uSol == 6) F0 = vec3(.02);\n" +
    "    if (uSol == 8) { float mousse = smoothstep(.84, .6, tx.r) * (.6 + .4 * bruit(vec3(p * 9., 4.))); alb = mix(alb, vec3(.02, .04, .015) * (.7 + .6 * bruit(vec3(p * 12., 5.))), mousse); }\n" +
    "    if (uSol == 1) {\n      vec2 fr = fract(p / 3.); float ex = min(fr.x, 1. - fr.x) * 3., ey = min(fr.y, 1. - fr.y) * 3., d = min(ex, ey);\n" +
    "      vec2 gd = ex < ey ? vec2(fr.x < .5 ? 1. : -1., 0.) : vec2(0., fr.y < .5 ? 1. : -1.);\n      float j = joint(d, .0015); alb = mix(alb, alb * .3, j * (1. - far)); rough = mix(rough, .8, j);\n" +
    "      vec2 rj = rainure(d, .0015, .002); H.yz = rj.y * gd; bs = .6;\n    }\n" +
    "  } else if (uSol == 0) {", "sol: if");
  return { solide: a, sol: s };
}

/**
 * The per-layer numbers of the shaders' arrays, from the manifest (textures/manifeste.json: per layer `tuile_m`, `mode`, `gains`, `moyennes`). Pure.
 * At tier 1 every matter keeps ONE grid (a 512 px texel is 4.5 to 7.8 mm: the second grid would cost three more reads for nothing).
 */
export function parametres(manifeste, palier) {
  const M = new Float32Array(64), C = new Float32Array(64), R = new Float32Array(64), D = new Float32Array(64), T = new Float32Array(64);
  for (const c of (manifeste && manifeste.couches) || []) {
    const i = c.couche | 0;
    if (i < 0 || i > 15) continue;
    const g = c.gains || {}, m = c.moyennes || {}, rgb = m.albedo_lin || [.2, .2, .2];
    const cc = g.couleur || [0, 0, 0], lum = v => .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
    // A floor that gives its colour: the gain (1 by default) is a trim around the luminance of the plan's own colour, so that the scan changes the grain, not the exposure.
    const egal = g.couleur && lum(rgb) > 1e-4 ? lum(cc) / lum(rgb) : 1;
    M.set([1 / (c.tuile_m || 2), (g.gain ?? 1) * egal, g.echelle_rugosite ?? 1, g.relief ?? 1], i * 4);
    C.set([rgb[0], rgb[1], rgb[2], g.teinte ?? 0], i * 4);
    R.set([m.rugosite ?? .6, m.occlusion ?? 1, c.mode === "isotrope" && palier >= 2 ? 1 : 0, g.saturation ?? 1], i * 4);
    D.set([g.rugosite_decalage ?? 0, g.rugosite_min ?? .04, g.rotation ? 1 : 0, g.contraste ?? 0], i * 4);
    T.set([cc[0], cc[1], cc[2], PENTE_MAX[c.id] || 0], i * 4);
  }
  return { M, C, R, D, T };
}
