// What AlmaS decides, as pure functions (D170 (d) 267 and 268): when she may speak, where she waits and where she floats ahead of the visitor. almas.js plays
// them in the page; Node plays them too. The plan says it in prose (final2/PLAN.md « AlmaS »): she says nothing for nine seconds at the start, six seconds in
// front of the map of Aether, while the book is held and all the time the visitor is in the garden; she speaks ONCE per room, when the visitor stops three
// seconds in front of a work or a door, rather than at each entry; she stays four metres ahead of the visitor, on the axis of their eyes, until she has
// spoken. Units are metres and seconds, x to the east, z to the south. No DOM, no clock of its own, no import.

export const SILENCE_DEBUT_S = 9;        // after the entrance
export const SILENCE_CARTE_S = 6;        // in front of the map of Aether (the work of type "carte"): she lets the visitor look first
export const ARRET_S = 3;                // standing in front of a work or a door
export const DEVANT_M = 4;               // ahead of the visitor, before her first words and when she leads
export const VITESSE_ARRET = 0.25;       // m/s under which the visitor is standing
export const SALLE_MUETTE = "jardin";    // the room where she says nothing, and stops, as long as the visitor is in it
const PORTE_PORTEE = 2.2, PORTE_FACE = 0.5;

/** Where she waits in a room (the plan's almas.attente), as [x, z], or null when the plan says nothing of it. */
export function ouAttend(plan, salle) {
  const a = plan?.almas?.attente?.[salle];
  return a && Number.isFinite(a.x) && Number.isFinite(a.z) ? [a.x, a.z] : null;
}

/**
 * What the visitor is in front of: a work within reach that the button offers (`proche`: { id, type }), else a door of the room they are in, within 2.2 m and
 * in front of them. `portes`: [{ id, x0, z0, x1, z1, de, vers }]. -> { genre: "oeuvre" | "porte", id, type } or null.
 */
export function devantQuoi(j, proche, portes, salle) {
  if (proche && proche.type !== "siege" && proche.type !== "relever") return { genre: "oeuvre", id: proche.id, type: proche.type };
  const fx = -Math.sin(j.yaw), fz = -Math.cos(j.yaw);
  let meilleure = null, dmin = Infinity;
  for (const p of portes || []) {
    if (p.de !== salle && p.vers !== salle) continue;
    const dx = (p.x0 + p.x1) / 2 - j.x, dz = (p.z0 + p.z1) / 2 - j.z, d = Math.hypot(dx, dz);
    if (d > PORTE_PORTEE || (dx * fx + dz * fz) / (d || 1) < PORTE_FACE) continue;
    if (d < dmin) { dmin = d; meilleure = p; }
  }
  return meilleure ? { genre: "porte", id: meilleure.id, type: "porte" } : null;
}

/** How long the visitor has stood in front of the same thing. */
export function creerArret() {
  let genre = null, ident = null, secondes = 0;                  // what she stands before (kept in two parts: no string is made at each frame)
  return {
    /** dt seconds; j: { vx, vz }; quoi: devantQuoi(...) or null. -> seconds stood in front of that thing. */
    avancer(dt, j, quoi) {
      const immobile = Math.hypot(j.vx || 0, j.vz || 0) < VITESSE_ARRET;
      if (!immobile || !quoi || quoi.genre !== genre || quoi.id !== ident) { genre = immobile && quoi ? quoi.genre : null; ident = immobile && quoi ? quoi.id : null; secondes = 0; }
      else secondes += dt;
      return secondes;
    },
    get secondes() { return secondes; },
    get id() { return genre === null ? null : `${genre}:${ident}`; },
    remettre() { genre = null; ident = null; secondes = 0; },
  };
}

/**
 * May she speak the words of this room now? `etat`: { visite (seconds since the entrance), salle, livreMain, quoi (devantQuoi), arret (seconds), vues (a Set of rooms
 * she has spoken in), paroles (the lines she has, by room id) }.
 */
export function peutParler({ visite, salle, livreMain, quoi, arret, vues, paroles }) {
  if (!salle || visite < SILENCE_DEBUT_S) return false;
  if (salle === SALLE_MUETTE) return false;
  if (livreMain) return false;
  if (vues.has(salle) || !paroles[salle]) return false;
  if (!quoi) return false;
  return arret >= (quoi.type === "carte" ? SILENCE_CARTE_S : ARRET_S);
}

/**
 * A point up to `dist` metres ahead of the visitor, on the axis of their eyes: the farthest of the points along it (every 20 cm, down to 1.2 m) that the body can
 * reach by a straight line and stand on; null when none. `libre(ax, az, bx, bz)` says whether the line is free, `pose(x, z)` whether the spot is.
 */
export function devantLe(j, libre, pose, dist = DEVANT_M) {
  const fx = -Math.sin(j.yaw), fz = -Math.cos(j.yaw);
  for (let d = dist; d >= 1.2 - 1e-9; d -= 0.2) {
    const x = j.x + fx * d, z = j.z + fz * d;
    if (libre(j.x, j.z, x, z) && pose(x, z)) return [x, z];
  }
  return null;
}
