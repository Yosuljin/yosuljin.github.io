// Le nom d'une salle sur le plan (touche M) et sur la mini-carte doit tenir dans sa salle, quelle que soit la langue.
// « THE COURTYARD » s'écrivait par-dessus « GALLERY » et « PASSAGE » sortait de sa salle de 2,6 m (décision 366).
// La largeur d'un nom se compte en em (une lettre latine et son espacement : 0,7 ; un caractère chinois : 1,1). Un nom qui ne tient pas se couche le long de
// la salle quand elle est haute et étroite et qu'il y tient ; sinon il prend une taille plus petite (`taille`, en mètres du plan : la plus grande que la salle permet).
// Rend { couche: bool, taille: nombre ou null } ; `taille` null = la taille du CSS (1,15 pour le plan, 1,3 pour la mini-carte) convient.
export const TAILLE_MAX = 1.3;   // la plus grande des deux tailles du CSS (la mini-carte)

export function largeurEnEm(texte) {
  let em = 0;
  for (const c of String(texte)) em += c.charCodeAt(0) > 0x2e80 ? 1.1 : 0.7;
  return em;
}

export function tailleDuNom(texte, largeur, hauteur) {
  const em = largeurEnEm(texte);
  if (!em || em * TAILLE_MAX <= largeur * 0.92) return { couche: false, taille: null };
  let place = largeur, couche = false;
  if (hauteur > largeur * 1.5 && em * TAILLE_MAX <= hauteur * 0.92) { place = hauteur; couche = true; }
  if (em * TAILLE_MAX <= place * 0.92) return { couche, taille: null };
  return { couche, taille: Math.floor(((place * 0.92) / em) * 1000) / 1000 };
}
