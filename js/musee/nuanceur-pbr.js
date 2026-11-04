// nuanceur-pbr.js — le nuanceur de surface de référence du musée « venu de Blender » (WebGL2, GLSL ES 3.00).
//
// ÉTAT : squelette écrit le 2 novembre 2026, NON LANCÉ et NON COMPILÉ (la machine servait à une partie de jeu).
// La première épreuve de la tranche verticale (TRANCHE-VERTICALE.md, T1) est de le compiler sur la vraie carte et de lire
// les journaux de compilation. Les formules sont expliquées dans NUANCEURS.md ; le format des données, dans FORMAT-PAQUET.md.
//
// Ce que fait le fragment, dans l'ordre :
//   1. le repère tangent (MikkTSpace, celui de Blender) et la parallaxe à occlusion (POM) sur les matières qui ont un relief ;
//   2. la normale du matériau (carte de normales OpenGL, deux canaux), la rugosité, l'occlusion, le métal ;
//   3. la lumière cuite de Cycles lue en trois directions (radiosity normal mapping, Valve) : elle suit la carte de normales ;
//   4. la couche d'usure (poussière, salissure, humidité, rayures) projetée dans le monde ;
//   5. le reflet : sonde octaédrique filtrée GGX, projetée sur la boîte de la salle, avec l'occlusion spéculaire ;
//   6. les lampes qui bougent (AlmaS, écrans) en direct ; les lampes cuites ne donnent ici que leur éclat sur les sols ;
//   7. l'émission, la brume en hauteur ; la sortie reste linéaire (le film, plus bas, fait le reste).
//
// Sources des formules (vérifiées, détail dans NUANCEURS.md) : Filament (D_GGX, V_SmithGGXCorrelated, F_Schlick, valeurs par
// défaut de l'anticrénelage spéculaire 0,15 et 0,2), Karis 2014 (EnvBRDFApprox), Lagarde (cubemap à parallaxe corrigée ;
// occlusion spéculaire), Valve 2006 (base de la carte de lumière en trois directions), LearnOpenGL (parallaxe à occlusion),
// three.js (AgX, licence MIT).

export const VERSION_NUANCEUR = 1;

// ---------- Les réglages de compilation, par palier ----------
// Tout est #define : un palier se compile une fois au départ. Les réglages qui changent pendant la visite (qualité adaptative)
// sont des uniforms, pas des #define, pour ne rien recompiler.
export const REGLAGES_PALIER = Object.freeze({
  // ordinateur : RTX 4050 ou mieux
  2: Object.freeze({ NL: 8, NS: 8, LMMODE: 3, POM: 1, POM_MAX: 24, PROBE: 1, USURE: 1, INSTANCE: 0, VERRE: 0 }),
  // téléphone : pas de parallaxe ni d'usure, la lumière cuite en trois directions mais en demi-résolution, deux lampes qui bougent
  // (AlmaS et une autre), deux éclats de lampes cuites. Le budget d'un téléphone moyen (28 cycles par pixel à 1 Mpx et 60 Hz, hypothèse
  // de la recherche « performance ») laisse peu : à mesurer avec malioc, puis réduire encore (LMMODE: 1, PROBE à un seul niveau).
  1: Object.freeze({ NL: 2, NS: 2, LMMODE: 3, POM: 0, POM_MAX: 8, PROBE: 1, USURE: 0, INSTANCE: 0, VERRE: 0 }),
});
const DEFAUTS = Object.freeze({ NL: 4, NS: 4, LMMODE: 3, POM: 0, POM_MAX: 8, PROBE: 1, USURE: 0, INSTANCE: 0, VERRE: 0 });

/** Le texte des #define pour un palier, avec des variantes : defines(2, { INSTANCE: 1 }). */
export function defines(palier, variante = {}) {
  const d = { ...DEFAUTS, ...(REGLAGES_PALIER[palier] || REGLAGES_PALIER[1]), ...variante };
  return Object.entries(d).map(([k, v]) => `#define ${k} ${v}`).join("\n");
}

// ---------- Commun aux deux étages ----------
// Décodage octaédrique d'un vecteur unitaire (Cigolle et al., JCGT 2014 ; le signe est testé sans sign() pour que 0 soit +).
const COMMUN = `
vec3 octDecode(vec2 e) {
  vec3 v = vec3(e.x, e.y, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) v.xy = (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
  return normalize(v);
}
vec2 octEncode(vec3 v) {
  v /= (abs(v.x) + abs(v.y) + abs(v.z));
  vec2 r = v.xy;
  if (v.z < 0.0) r = (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0);
  return r;
}
`;

// ---------- Sommets ----------
// Format « archi24 » (FORMAT-PAQUET.md) : 24 octets par sommet.
//   0  aPos   SHORT x4 normalisé (xyz, un octet de remplissage) ; position = aPos.xyz * uPosScale + uPosOffset
//   1  aNorm  SHORT x2 normalisé, octaédrique
//   2  aTan   BYTE  x4 normalisé : xy octaédrique, z = signe de la bitangente (+1 ou -1), w inutilisé
//   3  aUV0   UNSIGNED_SHORT x2 normalisé : uv0 = aUV0 * uUV0.xy + uUV0.zw (la matière, en unités de tuile)
//   4  aUV1   UNSIGNED_SHORT x2 normalisé : la carte de lumière, dans [0,1] de sa page
// Instances (avec INSTANCE = 1), diviseur 1 :
//   5  aIA    FLOAT x4 : xyz position, w échelle      6  aIQ  SHORT x4 normalisé : quaternion xyzw
//   7  aILM   UNSIGNED_SHORT x4 normalisé : rectangle de la carte de lumière (x, y, largeur, hauteur)
export const VS_SURFACE = (palier, variante) => `#version 300 es
precision highp float;
precision highp int;
${defines(palier, variante)}
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec2 aNorm;
layout(location = 2) in vec4 aTan;
layout(location = 3) in vec2 aUV0;
layout(location = 4) in vec2 aUV1;
#if INSTANCE
layout(location = 5) in vec4 aIA;
layout(location = 6) in vec4 aIQ;
layout(location = 7) in vec4 aILM;
#endif
uniform mat4 uVP;
uniform vec3 uPosScale;
uniform vec3 uPosOffset;
uniform vec4 uUV0;
out vec3 vW;
out vec3 vN;
out vec4 vT;
out vec2 vUV0;
out vec2 vUV1;
${COMMUN}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p = aPos.xyz * uPosScale + uPosOffset;
  vec3 n = octDecode(aNorm);
  vec3 t = octDecode(aTan.xy);
  float s = aTan.z < 0.0 ? -1.0 : 1.0;
#if INSTANCE
  vec4 q = normalize(aIQ);
  p = qrot(q, p * aIA.w) + aIA.xyz;
  n = qrot(q, n);
  t = qrot(q, t);
  vUV1 = aILM.xy + aUV1 * aILM.zw;
#else
  vUV1 = aUV1;
#endif
  vW = p;
  vN = n;
  vT = vec4(t, s);
  vUV0 = aUV0 * uUV0.xy + uUV0.zw;
  gl_Position = uVP * vec4(p, 1.0);
}`;

// ---------- Fragment ----------
export const FS_SURFACE = (palier, variante) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
${defines(palier, variante)}
in vec3 vW;
in vec3 vN;
in vec4 vT;
in vec2 vUV0;
in vec2 vUV1;
layout(location = 0) out vec4 oColor;

#define PI 3.14159265

// --- la scène ---
uniform vec3 uEye;
uniform vec4 uFogA;          // rgb : couleur de la brume (linéaire) ; a : densité à y = 0
uniform vec2 uFogB;          // x : décroissance avec la hauteur (par mètre)
uniform float uCeil;         // hauteur du plafond de la salle (humidité)
// --- la matière : quatre cartes, comme la recherche « matériaux » les livre ---
uniform sampler2D uTexA;     // albédo, sRGB (SRGB8_ALPHA8 : le matériel décode)
uniform sampler2D uTexN;     // normale OpenGL, deux canaux (RG8) ; z reconstruit
uniform sampler2D uTexO;     // R occlusion, G rugosité, B métal (RGBA8 linéaire)
uniform sampler2D uTexH;     // hauteur (R8), blanc = haut ; sert à la parallaxe
uniform vec4 uMatA;          // rgb : teinte (linéaire) ; a : force de la normale
uniform vec4 uMatB;          // x : échelle de rugosité ; y : décalage ; z : métal constant ; w : force de l'occlusion
uniform vec4 uMatC;          // x : relief en unités de tuile (profondeur_m / tuile_m) ; y, z : pas min et max ; w : distance de fondu (m)
uniform vec4 uMatD;          // rgb : émission (linéaire, déjà multipliée par sa force) ; a : 1 = le métal vient de la carte
// --- la couche d'usure ---
uniform sampler2D uWearM;    // R poussière, G salissure, B humidité, A rayures (masques)
uniform sampler2D uWearD;    // R,G normale des rayures ; B empreintes (opacité) ; A empreintes (rugosité)
uniform vec4 uWear;          // x poussière, y salissure, z humidité, w rayures : 0 à 1, par matière et par salle
uniform vec4 uWearScale;     // x : tuile des masques (m) ; y : tuile des détails (m)
// --- la lumière cuite : trois cartes, une par direction de la base de Valve ---
uniform sampler2D uLM0;
uniform sampler2D uLM1;
uniform sampler2D uLM2;
uniform float uLM;           // facteur sur la lumière cuite (pont d'exposition)
uniform vec3 uAmb;           // lumière ambiante quand il n'y a pas de carte
// --- le reflet : une sonde octaédrique, des niveaux de rugosité côte à côte ---
uniform sampler2D uProbe;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec3 uProbeAt;
uniform vec4 uProbeInfo;     // x : nombre de niveaux ; y, z : taille de l'atlas (px) ; w : intensité
uniform vec4 uProbeRect[6];  // x, y, largeur, hauteur de chaque niveau dans l'atlas (px, bordure d'un pixel comprise)
// --- les lampes qui bougent (diffus + éclat), puis les lampes cuites (éclat seul) ---
uniform int uNL;
uniform vec4 uLP[NL];        // xyz position ; w portée
uniform vec4 uLC[NL];        // rgb couleur x intensité ; w cos du bord du cône (-2 : point)
uniform vec4 uLD[NL];        // xyz direction ; w cos de l'intérieur du cône
uniform int uNS;
uniform vec4 uSP[NS];
uniform vec4 uSC[NS];
uniform vec4 uSD[NS];
uniform float uLsize;        // « grosseur » des lampes pour élargir l'éclat (départ 0,04)

${COMMUN}

// --- GGX : D, V (Smith corrélé), F (Schlick) — Filament, listings specularD, specularV, specularF ---
float D_GGX(float NoH, float a) { float a2 = a * a; float f = (NoH * a2 - NoH) * NoH + 1.0; return a2 / (PI * f * f); }
float V_Smith(float NoV, float NoL, float a) {
  float a2 = a * a;
  float gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  float gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}
vec3 F_Schlick(vec3 f0, float VoH) { return f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0); }

// --- anticrénelage de l'éclat par la variance de la normale — Filament (Materials : variance 0,15 ; seuil 0,2) ---
float rugositeFiltree(float perceptual, vec3 n) {
  vec3 du = dFdx(n), dv = dFdy(n);
  float variance = 0.15 * (dot(du, du) + dot(dv, dv));
  float alpha = perceptual * perceptual;
  float kernel = min(2.0 * variance, 0.2);
  float sq = clamp(alpha * alpha + kernel, 0.0, 1.0);
  return sqrt(sqrt(sq));
}

// --- le reflet ambiant : Karis 2014, « Physically Based Shading on Mobile » (version à six constantes) ---
vec3 envBRDF(vec3 f0, float rough, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
// --- occlusion spéculaire, Lagarde (formule de Filament : computeSpecularAO) ---
float occlusionSpeculaire(float NoV, float ao, float rough) {
  return clamp(pow(NoV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
}

// --- la sonde : projection sur la boîte (Lagarde), puis lecture dans l'atlas octaédrique ---
vec3 projeterBoite(vec3 R, vec3 P) {
  vec3 Rn = vec3(abs(R.x) < 1e-5 ? 1e-5 : R.x, abs(R.y) < 1e-5 ? 1e-5 : R.y, abs(R.z) < 1e-5 ? 1e-5 : R.z);
  vec3 t1 = (uBoxMax - P) / Rn;
  vec3 t2 = (uBoxMin - P) / Rn;
  vec3 tf = max(t1, t2);
  float d = min(min(tf.x, tf.y), tf.z);
  return (P + Rn * d) - uProbeAt;
}
vec3 niveauSonde(int lv, vec2 oct01) {
  vec4 r = uProbeRect[lv];
  vec2 px = r.xy + 1.0 + oct01 * (r.zw - 2.0);
  return texture(uProbe, px / uProbeInfo.yz).rgb;
}
vec3 couleurSonde(vec3 dir, float perceptual) {
  vec2 o = octEncode(normalize(dir)) * 0.5 + 0.5;
  float l = clamp(perceptual, 0.0, 1.0) * (uProbeInfo.x - 1.0);
  int l0 = int(floor(l));
  int l1 = min(l0 + 1, int(uProbeInfo.x) - 1);
  return mix(niveauSonde(l0, o), niveauSonde(l1, o), fract(l)) * uProbeInfo.w;
}

// --- la lumière cuite en trois directions (Valve, « Shading in Valve's Source Engine », SIGGRAPH 2006) ---
// Base orthonormée du repère tangent, chaque vecteur à 54,74 degrés de la normale ; vérifiée par un calcul le 2 novembre.
const vec3 RNM0 = vec3(-0.40824829, 0.70710678, 0.57735027);   // (-1/sqrt6, 1/sqrt2, 1/sqrt3)
const vec3 RNM1 = vec3(-0.40824829, -0.70710678, 0.57735027);  // (-1/sqrt6, -1/sqrt2, 1/sqrt3)
const vec3 RNM2 = vec3(0.81649658, 0.0, 0.57735027);           // (sqrt(2/3), 0, 1/sqrt3)
vec3 lumiereCuite(vec3 nt, vec2 uv) {
#if LMMODE == 3
  vec3 w = max(vec3(dot(nt, RNM0), dot(nt, RNM1), dot(nt, RNM2)), 0.0);
  w *= w;
  w /= max(w.x + w.y + w.z, 1e-4);
  return w.x * texture(uLM0, uv).rgb + w.y * texture(uLM1, uv).rgb + w.z * texture(uLM2, uv).rgb;
#elif LMMODE == 1
  return texture(uLM0, uv).rgb;
#else
  return uAmb;
#endif
}

// --- la parallaxe à occlusion : pas linéaires, puis interpolation entre les deux derniers (LearnOpenGL, « Parallax Mapping ») ---
// uv en unités de tuile ; Vt : vecteur vers l'oeil dans le repère tangent ; la hauteur est lue avec les dérivées de l'uv d'origine
// (sinon le choix du mip saute à l'intérieur de la boucle). v est inversé dans le paquet (origine en haut) : d'où le signe de y.
vec2 parallaxe(vec2 uv, vec3 Vt, vec2 ddx, vec2 ddy, float dist, out float profondeur) {
  profondeur = 0.0;
#if POM
  float fondu = 1.0 - smoothstep(uMatC.w * 0.5, uMatC.w, dist);
  float rel = uMatC.x * fondu;
  if (rel <= 1e-5) return uv;
  float vz = max(Vt.z, 0.2);
  vec2 dUV = vec2(-Vt.x, Vt.y) / vz * rel;
  float n = max(mix(uMatC.z, uMatC.y, clamp(Vt.z, 0.0, 1.0)) * (0.5 + 0.5 * fondu), 4.0);
  float dz = 1.0 / n;
  float dPrev = 0.0;
  float hPrev = 1.0 - textureGrad(uTexH, uv, ddx, ddy).r;
  for (int i = 1; i <= POM_MAX; i++) {
    if (float(i) > n) break;
    float d = float(i) * dz;
    float h = 1.0 - textureGrad(uTexH, uv + dUV * d, ddx, ddy).r;
    if (d >= h) {
      float a = dPrev - hPrev;          // < 0 : le rayon était au-dessus
      float b = d - h;                  // >= 0 : il est dessous
      profondeur = mix(dPrev, d, a / min(a - b, -1e-6));      // a - b <= 0 ; le plafond évite 0 / 0 quand le rayon touche la surface
      return uv + dUV * profondeur;
    }
    dPrev = d;
    hPrev = h;
  }
  profondeur = 1.0;
  return uv + dUV;
#else
  return uv;
#endif
}

// --- les lampes : une fonction pour les deux boucles ---
void lampe(vec4 lp, vec4 lc, vec4 ld, vec3 P, vec3 N, vec3 N0, vec3 V, float NoV, float alpha, vec3 f0, bool diffus, inout vec3 dif, inout vec3 spe) {
  vec3 L = lp.xyz - P;
  float d2 = max(dot(L, L), 1e-4);
  float d = sqrt(d2);
  L /= d;
  float NoL = dot(N, L);
  if (NoL <= 0.0 || dot(N0, L) <= -0.05) return;
  float w = clamp(1.0 - (d2 * d2) / (lp.w * lp.w * lp.w * lp.w), 0.0, 1.0);
  float att = w * w / (d2 + 0.3);
  if (lc.w > -1.5) att *= smoothstep(lc.w, ld.w, dot(-L, ld.xyz));
  if (att <= 0.0) return;
  float a = clamp(alpha + uLsize / d, 0.003, 1.0);
  vec3 H = normalize(L + V);
  float NoH = max(dot(N, H), 0.0);
  float VoH = max(dot(V, H), 0.0);
  vec3 rad = lc.rgb * att * NoL;
  if (diffus) dif += rad;
  spe += rad * F_Schlick(f0, VoH) * min(D_GGX(NoH, a) * V_Smith(NoV, NoL, a), 60.0);
}

// --- la couche d'usure : projetée dans le monde, par l'axe dominant de la normale ---
vec2 usureUV(vec3 P, vec3 n, float tuile) {
  vec3 a = abs(n);
  vec2 q = (a.y > a.x && a.y > a.z) ? P.xz : ((a.x > a.z) ? P.zy : P.xy);
  return q / tuile;
}

void main() {
  // 1. le repère tangent ; les dérivées de l'uv sont prises avant toute branche
  vec3 N0 = normalize(vN);
  vec3 T0 = normalize(vT.xyz - N0 * dot(N0, vT.xyz));
  vec3 B0 = cross(N0, T0) * vT.w;
  vec3 Vw = normalize(uEye - vW);
  float dist = length(uEye - vW);
  vec2 ddx = dFdx(vUV0);
  vec2 ddy = dFdy(vUV0);

  // 2. la parallaxe
  vec3 Vt = vec3(dot(Vw, T0), dot(Vw, B0), dot(Vw, N0));
  float prof;
  vec2 uv = parallaxe(vUV0, Vt, ddx, ddy, dist, prof);

  // 3. la matière
  vec3 alb = textureGrad(uTexA, uv, ddx, ddy).rgb * uMatA.rgb;
  vec2 nxy = (textureGrad(uTexN, uv, ddx, ddy).rg * 2.0 - 1.0) * uMatA.a;
  vec4 orm = textureGrad(uTexO, uv, ddx, ddy);
  float rough = clamp(orm.g * uMatB.x + uMatB.y, 0.045, 1.0);
  float metal = uMatD.a > 0.5 ? orm.b : uMatB.z;
  float ao = mix(1.0, orm.r, uMatB.w);

#if USURE
  {
    vec4 m = texture(uWearM, usureUV(vW, N0, uWearScale.x));
    vec4 dt = texture(uWearD, usureUV(vW, N0, uWearScale.y));
    float haut = smoothstep(0.35, 0.95, N0.y);
    float pied = exp(-vW.y * 1.6);
    float tete = exp(-max(uCeil - vW.y, 0.0) * 2.2);
    float poussiere = clamp(m.r * uWear.x * (0.35 + 0.65 * haut) * 2.0, 0.0, 1.0);
    float sale = clamp(m.g * uWear.y * (0.4 + 0.6 * pied) * 2.0, 0.0, 1.0);
    float humide = clamp(m.b * uWear.z * (0.3 + 0.7 * tete) * 2.0, 0.0, 1.0);
    alb = mix(alb, vec3(0.2, 0.18, 0.16), poussiere * 0.5);
    alb *= (1.0 - 0.5 * sale) * (1.0 - 0.35 * humide);
    rough = mix(rough, 0.9, poussiere * 0.6);
    rough = mix(rough, 0.25, humide * 0.4);
    nxy += (dt.rg * 2.0 - 1.0) * (m.a * uWear.w);
    rough = mix(rough, dt.a, dt.b * 0.5 * uWear.w);
  }
#endif

  // 4. la normale de la surface
  float nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0));
  vec3 nt = vec3(nxy, nz);
  vec3 N = normalize(T0 * nt.x + B0 * nt.y + N0 * nt.z);
  rough = rugositeFiltree(rough, N);
  float alpha = rough * rough;
  float NoV = max(dot(N, Vw), 1e-3);
  vec3 dcol = alb * (1.0 - metal);
  vec3 f0 = mix(vec3(0.04), alb, metal);

  // 5. la lumière cuite
  vec3 lm = lumiereCuite(nt, vUV1);
  vec3 color = dcol * lm * uLM * ao;

  // 6. le reflet de la sonde
#if PROBE
  {
    vec3 R = reflect(-Vw, N);
    vec3 Rp = projeterBoite(R, vW);
    float horizon = clamp(1.0 + dot(R, N0), 0.0, 1.0);
    horizon *= horizon;
    float so = occlusionSpeculaire(NoV, ao, rough);
    // la sonde est prise au centre de la salle : elle ne sait pas qu'un point est au fond d'un rayonnage. La lumière cuite le sait : un point
    // sombre ne reflète que peu de la sonde (0,05 : la luminance cuite au-dessus de laquelle la sonde compte en entier ; mesuré, T4).
    so *= mix(clamp(dot(lm, vec3(0.2126, 0.7152, 0.0722)) * uLM / 0.05, 0.0, 1.0), 1.0, metal);   // les métaux n'ont que ce reflet : on ne les éteint pas
    color += couleurSonde(Rp, rough) * envBRDF(f0, rough, NoV) * so * horizon;
  }
#endif

  // 7. les lampes qui bougent, puis l'éclat des lampes cuites
  vec3 dif = vec3(0.0);
  vec3 spe = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    if (i >= uNL) break;
    lampe(uLP[i], uLC[i], uLD[i], vW, N, N0, Vw, NoV, alpha, f0, true, dif, spe);
  }
  for (int i = 0; i < NS; i++) {
    if (i >= uNS) break;
    lampe(uSP[i], uSC[i], uSD[i], vW, N, N0, Vw, NoV, alpha, f0, false, dif, spe);
  }
  color += dcol / PI * dif * ao + spe;

  // 8. l'émission, la brume
  color += uMatD.rgb;
  vec3 ray = vW - uEye;
  float t = length(ray);
  float dy = ray.y / max(t, 1e-4);
  float b = uFogB.x;
  float k = abs(b * dy) < 1e-4 ? t : (1.0 - exp(-b * dy * t)) / (b * dy);
  float brume = 1.0 - exp(-uFogA.a * exp(-b * uEye.y) * k);
  color = mix(color, uFogA.rgb, clamp(brume, 0.0, 1.0));
  oColor = vec4(color, 1.0);
}`;

// ---------- Le film : la lumière, le halo, AgX, le grain ----------
// Remplace FILM_FS de rendu-lieu.js (ACES de Narkowicz). AgX : Blender l'a comme transformation de vue depuis la 4.0 ; le code
// ci-dessous vient de three.js (licence MIT, src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js, branche dev),
// matrices et coefficients relus le 2 novembre 2026. COURBE = 0 : AgX ; COURBE = 1 : ACES de Narkowicz, comme avant.
// gammaAgx : l'exposant qui relit la sortie de la courbe. 2,2 est celui de three.js ; la configuration de couleurs de Blender 5.2
// (config.ocio, vue « AgX Base Rec.1886 », lignes 337 à 347) relit la sienne en Rec.1886, donc 2,4 : jusqu'à 8 niveaux sur 255
// d'écart dans les gris moyens. L'épreuve T7 compare la rampe de 21 gris de Blender (rampe_agx.png) et retient le plus proche.
export const FILM_FS = (courbe = 0, gammaAgx = 2.2) => `#version 300 es
precision highp float;
#define COURBE ${courbe}
#define AGX_GAMMA ${Number(gammaAgx).toFixed(2)}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExpo;
uniform float uBloomK;
uniform float uT;
uniform float uGrain;
uniform vec2 uRes;
in vec2 vUV;
out vec4 o;
float h(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
const mat3 SRGB_VERS_2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
const mat3 REC2020_VERS_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const mat3 AGX_INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
                            vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
                            vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
const mat3 AGX_OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
                             vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
                             vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
vec3 agxContraste(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 c) {
  const float MIN_EV = -12.47393;
  const float MAX_EV = 4.026069;
  c = SRGB_VERS_2020 * c;
  c = AGX_INSET * c;
  c = log2(max(c, 1e-10));
  c = clamp((c - MIN_EV) / (MAX_EV - MIN_EV), 0.0, 1.0);
  c = agxContraste(c);
  c = AGX_OUTSET * c;
  c = pow(max(c, vec3(0.0)), vec3(AGX_GAMMA));
  c = REC2020_VERS_SRGB * c;
  return clamp(c, 0.0, 1.0);
}
vec3 oetfSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  vec2 d = vUV - 0.5;
  float r2 = dot(d, d);
  vec2 ca = d * r2 * 0.01;
  vec3 c = vec3(texture(uScene, vUV - ca).r, texture(uScene, vUV).g, texture(uScene, vUV + ca).b);
  c += texture(uBloom, vUV).rgb * uBloomK;
  c *= uExpo;
#if COURBE == 0
  c = agx(c);
#else
  c = aces(c * 0.9);
#endif
  c *= mix(1.0, smoothstep(0.85, 0.18, r2 * 1.9), 0.32);
  c = oetfSRGB(c);
  vec2 px = vUV * uRes;
  float g = h(px + fract(uT * 7.31) * 413.0) + h(px * 1.37 + fract(uT * 3.17) * 211.0) - 1.0;
  c += g * uGrain * (1.0 - 0.6 * c);
  c += (h(px + 17.3) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

// ---------- La verre (vitrines) : même fichier, une variante ----------
// À écrire avec la tranche : Fresnel de Schlick sur la sonde (rugosité 0,03), teinte légère, alpha prémultiplié ; voir NUANCEURS.md §9.

// ---------- Les noms d'uniforms que le rendu met à jour (le rendu les range dans une table à la compilation) ----------
export const UNIFORMS_SURFACE = Object.freeze([
  "uVP", "uPosScale", "uPosOffset", "uUV0", "uEye", "uFogA", "uFogB", "uCeil",
  "uTexA", "uTexN", "uTexO", "uTexH", "uMatA", "uMatB", "uMatC", "uMatD",
  "uWearM", "uWearD", "uWear", "uWearScale",
  "uLM0", "uLM1", "uLM2", "uLM", "uAmb",
  "uProbe", "uBoxMin", "uBoxMax", "uProbeAt", "uProbeInfo", "uProbeRect",
  "uNL", "uLP", "uLC", "uLD", "uNS", "uSP", "uSC", "uSD", "uLsize",
]);

// Les commentaires des nuanceurs sont en français : le GLSL ES n'est sûr qu'en ASCII (les pilotes, ANGLE compris, ne promettent
// rien d'autre). On retire les accents juste avant la compilation ; un test de Node vérifie qu'il ne reste que de l'ASCII.
export const ascii = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x00-\x7F]/g, " ");

// ---------- Compiler sans bloquer : tous les programmes d'abord, les liens ensuite, la lecture à la fin ----------
// KHR_parallel_shader_compile existe sur 76,86 % des machines mesurées (web3dsurvey) : sans lui, on compile quand même, plus lentement.
export function compilerProgramme(gl, vs, fs) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, ascii(src)); gl.compileShader(s); return s; };
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs), p = gl.createProgram();
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  const prog = { p, u: {}, pret: false, erreur: null, journal: "" };
  prog.terminer = () => {
    if (prog.pret) return prog;
    // le journal (avertissements compris) est lu avant tout : la QA le garde, et un lien réussi peut en porter un
    prog.journal = [["sommets", gl.getShaderInfoLog(v)], ["fragments", gl.getShaderInfoLog(f)], ["lien", gl.getProgramInfoLog(p)]]
      .filter(([, t]) => t && t.trim()).map(([k, t]) => `${k} : ${t.trim()}`).join("\n");
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      prog.erreur = prog.journal || "lien";
      throw new Error(prog.erreur);
    }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      prog.u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name);
    }
    gl.deleteShader(v);
    gl.deleteShader(f);
    prog.pret = true;
    return prog;
  };
  return prog;
}

/** Attend la fin de la compilation en parallèle (si l'extension existe), sans bloquer le fil. */
export function attendreProgrammes(gl, programmes, delaiMs = 15000) {
  const ext = gl.getExtension("KHR_parallel_shader_compile");
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const tour = () => {
      const fini = !ext || programmes.every(pr => gl.getProgramParameter(pr.p, ext.COMPLETION_STATUS_KHR));
      if (fini) {
        try { for (const pr of programmes) pr.terminer(); resolve(programmes); } catch (e) { reject(e); }
      } else if (performance.now() - t0 > delaiMs) reject(new Error("compilation trop longue"));
      else setTimeout(tour, 16);
    };
    tour();
  });
}
