// The camera as a body (tiers 1 and 2, D170 (d) 141): the head dips at each step and sways from one foot to the other,
// the view leans a little with the sway, the body breathes when it stands still, the view opens a little when it runs.
// The steps are counted on the distance really walked, with the same stride as the steps one hears (pas.js foulee), so
// a dip falls with a footfall. Small on purpose: about 1.6 cm of dip, 9 mm of sway, a quarter of a degree of lean.
// Pure: no DOM, no clock of its own (the caller passes the time), so Node can run it.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** pas.js: the length of a stride for a speed (m/s). A copy, so that the image does not load the sound to walk. */
export const foulee = v => clamp(0.55 + 0.22 * v, 0.62, 1.5);

/**
 * `reference`: the pace of the walk the sway is made for (m/s), a number or a function read at each frame (musee.js passes `() => marche.allure`, so that a walk set to 2.5 m/s does not sway
 * a quarter too much: D170 (d) 282). The view opens at 2.9 m/s, between any walking pace and the brisk one (3.2).
 */
export function createCorps({ creux = 0.016, balance = 0.009, penche = 0.0045, souffle = 0.0035, ouverture = 0.06, reference = 2.0 } = {}) {
  let dist = 0, amp = 0, zoom = 1, lx = null, lz = null;
  const sortie = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, zoom: 1 };
  /**
   * cam: the walk's camera { x, y, z, yaw, pitch }; j: the walker { x, z, vx, vz }; dt in seconds; t the time in seconds;
   * marche: whether the visitor walks (false while sitting, reading, before the entrance). Returns the camera to draw with
   * (the same object every call: read it at once).
   */
  return function porter(cam, j, dt, t, marche) {
    if (lx !== null && marche) dist += Math.min(1, Math.hypot(j.x - lx, j.z - lz));
    lx = j.x; lz = j.z;
    const v = Math.hypot(j.vx || 0, j.vz || 0);
    const k = 1 - Math.exp(-Math.max(0, dt) * 6);
    const ref = clamp(typeof reference === "function" ? +reference() : +reference, 0.5, 6) || 2.0;
    amp += ((marche ? clamp(v / ref, 0, 1.4) : 0) - amp) * k;
    zoom += ((marche && v > 2.9 ? 1 + ouverture : 1) - zoom) * (1 - Math.exp(-Math.max(0, dt) * 3));
    const ph = Math.PI * dist / foulee(Math.max(v, 0.5));
    const dip = -creux * amp * (0.5 - 0.5 * Math.cos(2 * ph));
    const lat = balance * amp * Math.sin(ph);
    const repos = souffle * (1 - clamp(amp, 0, 1)) * Math.sin(t * Math.PI * 2 / 4.6);
    const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    sortie.x = cam.x + rx * lat; sortie.z = cam.z + rz * lat; sortie.y = cam.y + dip + repos;
    sortie.yaw = cam.yaw; sortie.pitch = cam.pitch + 0.0025 * amp * Math.cos(2 * ph);
    sortie.roll = penche * amp * Math.sin(ph);
    sortie.zoom = zoom;
    return sortie;
  };
}
