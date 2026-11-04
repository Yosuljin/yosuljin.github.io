// The sound mixer's panel: a "Régler" button beside the SON button and, under it, up to four bars (Volume général, Musique, Ambiances et
// bruits de pas, Voix d'AlmaS), each a native range input with its label, its value in percent and a "Remettre" button. Made here, from
// sound.js, so every page has it without a line of its HTML; sound.js hands in everything it needs (`api`), this module imports nothing.
//   - the SON button keeps its gesture (one press, on or off); the new button only opens and closes the panel;
//   - a non-modal <dialog>: arrows, Home, End and PageUp/PageDown move a bar (the native slider); Escape closes and gives the focus back to
//     "Régler", whatever holds the focus; a press outside closes it, and so does the focus that leaves it (Tab out of the last "Remettre"):
//     left open it would sit over the page and hide what takes the focus next. The page behind keeps working;
//   - the bar moves the sound as it moves (`regler(cle, n, false)`); the value is written once the thumb is released (`garder()`);
//   - the Musique bar shows only once a music exists (`api.musique()`);
//   - for a screen reader: the sentence about the state of the sound is a live region that is always there (the dialog is described by
//     it), and "Remettre" says what it did in a second one, which is read and not seen.
// The texts go through Langue.t (js/langue.js) when it is there, with the French as the fallback ({n} is replaced).
const t = (cle, fr, vars) => {
  const L = globalThis.Langue;
  const s = L && typeof L.t === "function" ? L.t(cle, fr) : fr;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
};
const NOMS = { ensemble: t("mixeur.nom.ensemble", "Volume général"), musique: t("mixeur.nom.musique", "Musique"), ambiances: t("mixeur.nom.ambiances", "Ambiances et bruits de pas"), voix: t("mixeur.nom.voix", "Voix d’AlmaS") };
const PANNEAU = "mixeur";

/** What a screen reader says for a bar. */
const dit = n => (n <= 0 ? t("mixeur.silence", "0 pour cent, silence") : t("mixeur.pourcent", "{n} pour cent", { n }));

export function monterMixeur(sonBouton, api) {
  const doc = sonBouton?.ownerDocument;
  if (!doc || !api || doc.getElementById?.(PANNEAU)) return null;

  // ---------- the button ----------
  const bouton = doc.createElement("button");
  bouton.type = "button";
  bouton.className = "sound-adjust";
  bouton.setAttribute("aria-label", t("mixeur.bouton.aria", "Régler le son"));
  bouton.setAttribute("aria-haspopup", "dialog");
  bouton.setAttribute("aria-expanded", "false");
  bouton.setAttribute("aria-controls", PANNEAU);
  bouton.dataset.mixeurBouton = "";
  bouton.innerHTML = '<span class="sound-adjust-icon" aria-hidden="true"><i></i><i></i><i></i></span><span class="sound-adjust-word"></span>';
  bouton.querySelector(".sound-adjust-word").textContent = t("mixeur.bouton", "RÉGLER");

  // ---------- the panel ----------
  const panneau = doc.createElement("dialog");
  panneau.id = PANNEAU;
  panneau.className = "mixeur";
  panneau.setAttribute("aria-labelledby", `${PANNEAU}-titre`);
  panneau.setAttribute("aria-describedby", `${PANNEAU}-note`);
  // Two live regions, never hidden (a text born with its container is not always announced): the sentence about the state of the sound
  // (off, LITE, the whole at zero) and the answer of "Remettre".
  panneau.innerHTML =
    `<div class="mixeur-tete"><p class="mixeur-titre" id="${PANNEAU}-titre"></p>` +
    '<button type="button" class="mixeur-fermer"></button></div>' +
    `<p class="mixeur-note" id="${PANNEAU}-note" role="status"></p>` +
    '<p class="sr-only mixeur-annonce" role="status"></p>' +
    '<div class="mixeur-liste"></div>';
  panneau.querySelector(".mixeur-titre").textContent = t("mixeur.titre", "Régler le son");
  panneau.querySelector(".mixeur-fermer").textContent = t("mixeur.fermer", "Fermer");
  const liste = panneau.querySelector(".mixeur-liste");
  const note = panneau.querySelector(".mixeur-note");
  const annonce = panneau.querySelector(".mixeur-annonce");
  const fermer = panneau.querySelector(".mixeur-fermer");

  const barres = {};
  for (const cle of api.barres) {
    const rang = doc.createElement("div");
    rang.className = "mixeur-barre";
    rang.dataset.barre = cle;
    rang.innerHTML =
      `<label class="mixeur-nom" for="${PANNEAU}-${cle}">${NOMS[cle]}</label>` +
      '<span class="mixeur-valeur" aria-hidden="true"></span>' +
      `<input class="mixeur-curseur" id="${PANNEAU}-${cle}" type="range" min="0" max="100" step="1">` +
      // The visible word comes first in the name; the rest says what is put back and to what.
      `<button type="button" class="mixeur-remettre" aria-label="${t("mixeur.remettre.aria", "Remettre {nom} à {n} pour cent", { nom: NOMS[cle], n: api.defaut[cle] })}">${t("mixeur.remettre", "Remettre")}</button>`;
    liste.appendChild(rang);
    barres[cle] = { rang, curseur: rang.querySelector("input"), valeur: rang.querySelector(".mixeur-valeur"), remettre: rang.querySelector(".mixeur-remettre") };
  }

  /** The bar shown as the sound holds it (value, percent, text for screen readers, filled length of the track). */
  function peindre(cle, n) {
    const b = barres[cle];
    if (!b) return;
    if (Number(b.curseur.value) !== n) b.curseur.value = String(n);
    b.valeur.textContent = `${n} %`;
    b.curseur.setAttribute("aria-valuetext", dit(n));
    b.curseur.style.setProperty("--p", `${n}%`);
  }
  function tout() {
    const m = api.lire();
    for (const cle of api.barres) peindre(cle, m[cle]);
    // The Musique bar comes only when a music exists.
    if (barres.musique) barres.musique.rang.hidden = !api.musique();
  }
  /** One short line when the bars cannot be heard: the sound is off, LITE has paused it, or the whole is at zero. It is written only when
   *  it changes: a live region says again what is written again, and a key pressed on a bar must not repeat the sentence. */
  function dire() {
    const texte = !api.sonActif() ? t("mixeur.note.coupe", "Le son est coupé. Rallumez-le avec le bouton SON, à gauche de Régler.")
      : api.lite() ? t("mixeur.note.lite", "Le mode LITE met le son en pause. Passez en FULL 3D pour l’entendre.")
      : api.lire().ensemble === 0 ? t("mixeur.note.zero", "Le volume général est à zéro : on n’entend rien.") : "";
    if (note.textContent !== texte) note.textContent = texte;
  }

  for (const cle of api.barres) {
    const { curseur, remettre } = barres[cle];
    // While the thumb moves (or a key is pressed) the sound follows; the value is written once, after the release.
    curseur.addEventListener("input", () => api.regler(cle, Number(curseur.value), false));
    curseur.addEventListener("change", () => api.garder());
    remettre.addEventListener("click", () => {
      api.remettre(cle); peindre(cle, api.lire()[cle]);
      // The focus stays on the button: say what has just changed (emptied first, so that two presses in a row are said twice).
      annonce.textContent = "";
      setTimeout(() => { annonce.textContent = t("mixeur.annonce", "{nom} : retour à {n} pour cent.", { nom: NOMS[cle], n: api.lire()[cle] }); }, 60);
    });
  }

  // ---------- opening and closing ----------
  let ouvert = false;
  const ouvrir = () => {
    if (ouvert) return;
    ouvert = true;
    tout();
    dire();
    if (typeof panneau.show === "function") panneau.show(); else panneau.setAttribute("open", "");
    bouton.setAttribute("aria-expanded", "true");
    bouton.classList.add("is-open");
    // The focus goes to the first bar that shows.
    const premier = api.barres.map(c => barres[c]).find(b => !b.rang.hidden);
    premier?.curseur.focus();
  };
  const clore = (rendreLeFocus = false) => {
    if (!ouvert) return;
    ouvert = false;
    if (typeof panneau.close === "function") panneau.close(); else panneau.removeAttribute("open");
    bouton.setAttribute("aria-expanded", "false");
    bouton.classList.remove("is-open");
    if (rendreLeFocus) bouton.focus();
  };
  bouton.addEventListener("click", () => (ouvert ? clore(false) : ouvrir()));
  fermer.addEventListener("click", () => clore(true));
  // Escape closes and gives the focus back to "Régler", whatever holds the focus (the panel, SON, or the page after a press on the panel's
  // title); this listener is on the document, so it comes before the page's own Escape (the museum's, on the window), which sees it was used.
  doc.addEventListener("keydown", e => { if (ouvert && e.key === "Escape") { e.preventDefault(); clore(true); } });
  // The focus that leaves the panel (Tab, Shift+Tab, a script) closes it: left open it would sit over the page and hide what takes the focus
  // next (WCAG 2.4.11). SON and "Régler" are part of the adjusting: the focus may go there.
  doc.addEventListener("focusin", e => {
    const cible = e.target;
    if (!ouvert || panneau.contains?.(cible) || bouton.contains?.(cible) || sonBouton.contains?.(cible)) return;
    clore(false);
    // Closing a dialog may hand the focus back to what held it before (some engines do, even for a non-modal one): it stays where it went.
    if (doc.activeElement !== cible) cible.focus?.();
  });
  // A press anywhere else closes it (not on the panel, "Régler" or SON: the sound can be turned on and off while adjusting).
  doc.addEventListener("pointerdown", e => {
    if (!ouvert) return;
    const cible = e.target;
    if (panneau.contains?.(cible) || bouton.contains?.(cible) || sonBouton.contains?.(cible)) return;
    clore(false);
  }, true);

  // ---------- the sound's own changes ----------
  api.surMixage(() => { tout(); if (ouvert) dire(); });
  api.surSon(() => { if (ouvert) dire(); });
  api.surMode(() => { if (ouvert) dire(); });

  sonBouton.after(bouton);
  bouton.after(panneau);
  tout();
  return { bouton, panneau, barres, ouvrir, fermer: clore, estOuvert: () => ouvert };
}
