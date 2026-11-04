// Which drawing the museum gets, chosen once at the start from what the device says of itself (D170 (d) 142):
//   0  the museum of today (rendu.js): every device with WebGL, and the ones the place would be too slow on;
//   1  the place on a phone or a small machine (rendu-lieu.js: fewer lamps per room, two samples, a lighter film);
//   2  the place on a computer (twelve lamps per room, four samples, the beams in the air, a longer bloom).
// The place needs WebGL2 and a colour buffer in floats; a renderer in software (SwiftShader, llvmpipe: what a browser
// falls back on without a graphics card) gets tier 0, as it would draw the place at two images a second. On 127.0.0.1 only,
// the QA forces the tier (`force`, from window.__YOSULJIN_PALIER, or ?palier=0, 1 or 2 in the address). Nothing is stored:
// the same device gets the same tier each visit.

// The place (tiers 1 and 2) reads any plan (D170 (d) 200): the plan no longer decides the tier, the device does. A plan with no data for the place
// (`planSansLieu`, which no plan of the museum is) keeps tier 0, which draws it from its data alone (rendu-plan.js).
const LOGICIEL = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/i;

/** { palier, raison }: the tier, and why (said in the page's data for the QA, never to the visitor). */
export function choisirPalier({ local = false, recherche = "", force, planSansLieu = false } = {}) {
  if (planSansLieu) return { palier: 0, raison: "plan" };
  if (local) {
    if (force === 0 || force === 1 || force === 2) return { palier: force, raison: "qa" };
    const m = /[?&]palier=([012])(?:&|$)/.exec(recherche || "");
    if (m) return { palier: Number(m[1]), raison: "qa" };
  }
  let c = null, gl = null;
  try {
    c = document.createElement("canvas");
    // A context the browser would give only by drawing in software is refused here (failIfMajorPerformanceCaveat).
    gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  } catch { gl = null; }
  if (!gl) return { palier: 0, raison: "webgl2" };
  try {
    const flottants = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    if (!flottants) return { palier: 0, raison: "flottants" };
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const carte = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
    if (LOGICIEL.test(carte)) return { palier: 0, raison: "logiciel" };
    const n = navigator, petit = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const memoire = Number(n.deviceMemory) || 8, coeurs = Number(n.hardwareConcurrency) || 8;
    if (petit || memoire < 4 || coeurs <= 4) return { palier: 1, raison: petit ? "tactile" : "machine" };
    return { palier: 2, raison: "ordinateur" };
  } finally {
    try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {}
  }
}
