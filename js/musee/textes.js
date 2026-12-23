// Les mots du musée dans la langue du visiteur (js/langue.js : Langue.t). Les noms des salles, des œuvres et des inscriptions viennent du plan,
// écrit en français (plan.js) : ils sont traduits ici, une fois, au chargement, par leur texte français. La page choisit sa langue avant que
// ce module soit lu ; sans js/langue.js (Node, une page sans traduction) tout reste en français.
//   t(cle, fr, vars)  le texte d'une clé, ou le français écrit à côté ;
//   tx(fr)            un texte du plan (nom de salle, d'œuvre, d'inscription, verbe), traduit s'il a sa ligne plus bas, sinon tel quel ;
//   localiser(plan)   le plan avec ses textes traduits (le même objet, si rien ne change : le français).
// Les noms propres (Aether, Lumina, TheHive, Furu, AlmaS, Frame, Libera, Miscellaneous, L’Œil de Linh) n'ont pas de ligne : ils ne changent pas.
export const t = (cle, fr, vars) => {
  const L = globalThis.Langue;
  return L && typeof L.t === "function" ? L.t(cle, fr, vars) : fr;
};

const NOMS = new Map();
const m = { t(cle, fr) { NOMS.set(fr, t(cle, fr)); } };

// Les salles : leur nom, leur nom court (puces, plan, murs), ce que dit leur porte.
m.t("musee.nom.passage", "Le passage");
m.t("musee.nom.passage.court", "PASSAGE");
m.t("musee.nom.hall", "Le hall");
m.t("musee.nom.hall.court", "LE HALL");
m.t("musee.nom.vestibule", "Le vestibule d'Aether");
m.t("musee.nom.vestibule.court", "VESTIBULE");
m.t("musee.nom.cour", "La cour");
m.t("musee.nom.cour.court", "LA COUR");
m.t("musee.nom.galerie", "La galerie");
m.t("musee.nom.galerie.court", "GALERIE");
m.t("musee.nom.photographie", "Photographie");
m.t("musee.nom.photographie.maj", "PHOTOGRAPHIE");
m.t("musee.nom.photographie.court", "PHOTO");
m.t("musee.nom.mondes", "Mondes");
m.t("musee.nom.mondes.court", "MONDES");
m.t("musee.nom.jeux", "Game Development");
m.t("musee.nom.jeux.maj", "GAME DEVELOPMENT");
m.t("musee.nom.jeux.court", "JEUX");
m.t("musee.nom.ecriture", "Écriture");
m.t("musee.nom.ecriture.court", "ÉCRITURE");
m.t("musee.nom.jardin", "Le jardin");
m.t("musee.nom.jardin.court", "JARDIN");
m.t("musee.sous.sentience", "PROJET SENTIENCE");
m.t("musee.sous.chambre", "LA CHAMBRE NOIRE");
m.t("musee.sous.mondes", "LIBERA · CE SITE");
m.t("musee.sous.jeux", "FRAME, MON PREMIER JEU");
m.t("musee.sous.biblio", "LA BIBLIOTHÈQUE");
m.t("musee.sous.jeux.vieux", "MES JEUX VIDÉO");
m.t("musee.sous.mondes.vieux", "MES AUTRES PROJETS");

// Les œuvres : leur nom, ce qu'elles disent en dessous, le verbe du bouton.
m.t("musee.oeuvre.carte", "La carte d’Aether");
m.t("musee.sous.carte", "LUMINA ET CE QUI LA CONSTRUIT");
m.t("musee.sous.lumina", "CE QUI LA FAIT PENSER");
m.t("musee.sous.thehive", "LÀ OÙ LUMINA VIVRA");
m.t("musee.sous.furu", "LE SENS DE SON CORPS");
m.t("musee.sous.reminiscence", "SA MÉMOIRE");
m.t("musee.sous.almas", "LE PREMIER AGENT");
m.t("musee.sous.net", "NET ET LARA");
m.t("musee.oeuvre.trajectoire", "La trajectoire");
m.t("musee.sous.trajectoire", "LE PROCHAIN MOUVEMENT EST ALMAS");
m.t("musee.oeuvre.quielle", "Qui elle sera");
m.t("musee.sous.quielle", "LUMINA, ELLE-MÊME");
m.t("musee.oeuvre.regles", "Mes règles");
m.t("musee.sous.regles", "TROIS RÈGLES");
m.t("musee.oeuvre.autres", "Les autres projets");
m.t("musee.sous.autres", "LA LUMINA, GREFFE, LUCARNE, TEMOIN, RÉSEAU");
m.t("musee.oeuvre.inscrits", "Inscrits");
m.t("musee.sous.inscrits", "PAS DES PROJETS");
m.t("musee.sous.frame", "TITRE PROVISOIRE");
m.t("musee.oeuvre.jeux", "Jeux");
m.t("musee.sous.jeux.un", "CONCEPTION ET ATELIER EN COURS");
m.t("musee.oeuvre.souhaits", "Liste de souhaits");
m.t("musee.sous.souhaits", "MONDE ET RÉCIT EN CONSTRUCTION");
m.t("musee.oeuvre.site", "Ce site");
m.t("musee.sous.site", "LE MUSÉE, EN MAQUETTE");
m.t("musee.sous.libera", "DES APPLICATIONS, ENCORE UNE IDÉE");
m.t("musee.oeuvre.ville", "Ville");
m.t("musee.oeuvre.nuit", "Nuit");
m.t("musee.oeuvre.architecture", "Architecture");
m.t("musee.oeuvre.nature", "Nature");
m.t("musee.oeuvre.presences", "Présences");
m.t("musee.oeuvre.autres.photo", "Autres");
m.t("musee.oeuvre.series", "Les séries");
m.t("musee.sous.series", "AUCUNE POUR L’INSTANT");
m.t("musee.sous.livre", "EN RÉÉCRITURE");
m.t("musee.sous.pupitre", "MON RÉCIT");
m.t("musee.verbe.regarder", "REGARDER");
m.t("musee.verbe.prendre", "PRENDRE");
m.t("musee.verbe.asseoir", "S’ASSEOIR");
m.t("musee.verbe.poser", "POSER LE LIVRE");
m.t("musee.verbe.lire", "LIRE");
m.t("musee.verbe.relever", "SE RELEVER");
m.t("musee.verbe.lampe", "DÉPLACER LA LAMPE");

// Les sièges et la lampe du modèle (poses.js), les cuves de la chambre noire, ce qui est écrit sur les murs et sur l'écran de Frame.
m.t("musee.siege.tabouret", "Un tabouret");
m.t("musee.siege.banc", "Un banc");
m.t("musee.siege.chaise", "Une chaise");
m.t("musee.geste.lampe", "La lampe du maquettiste");
m.t("musee.cuve.fixateur", "FIXATEUR");
m.t("musee.cuve.arret", "ARRÊT");
m.t("musee.cuve.revelateur", "RÉVÉLATEUR");
m.t("musee.mur.titre", "LE MUSÉE · ENTRE LES MONDES");
m.t("musee.ecran.genre", "JEU VIDÉO · TITRE PROVISOIRE");
m.t("musee.ecran.slogan", "Mon premier jeu vidéo.");
m.t("musee.ecran.etat", "Conception et atelier en cours.");

/** Un texte du plan dans la langue du visiteur : sa traduction si le musée en a une, sinon le texte tel quel. */
export const tx = fr => (typeof fr === "string" && NOMS.has(fr) ? NOMS.get(fr) : fr);

const CHAMPS_SALLE = ["nom", "court", "sous"], CHAMPS_OEUVRE = ["nom", "sous", "verbe"];
/**
 * Le plan avec les textes que le visiteur lit traduits : le nom, le nom court et la ligne de chaque salle ; le nom, la ligne et le verbe de chaque œuvre ; les mots
 * gravés du décor. Les identifiants ne changent pas. Le français (rien à traduire) rend le plan lui-même, le même objet.
 */
export function localiser(plan) {
  let change = false;
  const tout = (o, champs) => {
    const r = { ...o };
    for (const c of champs) if (typeof o[c] === "string") { const v = tx(o[c]); if (v !== o[c]) { r[c] = v; change = true; } }
    return r;
  };
  const salles = (plan.salles || []).map(s => tout(s, CHAMPS_SALLE));
  const oeuvres = (plan.oeuvres || []).map(o => tout(o, CHAMPS_OEUVRE));
  const decor = (plan.decor || []).map(d => {
    if (!Array.isArray(d.texte)) return d;
    const texte = d.texte.map(tx);
    if (texte.every((v, i) => v === d.texte[i])) return d;
    change = true;
    return { ...d, texte };
  });
  return change ? { ...plan, salles, oeuvres, decor } : plan;
}
