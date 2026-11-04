/* Les saisons du site : le vrai calendrier.
   Script classique (pas un module) : chaque page le charge avant boot.js, et Node le lit tel quel pour les essais
   (_outils/qa/saisons-langues-2026-11-02/mesure/saisons.mjs). Rien ici ne touche à la page, sauf appliquer().

   Ce que ça décide, d'après la date de l'appareil (jamais envoyée nulle part) :
   - la saison ASTRONOMIQUE, au vrai instant de l'équinoxe ou du solstice (Meeus, chap. 27) ; au sud de l'équateur
     les saisons sont inversées (d'après le fuseau horaire, sans position) ;
   - la fête en cours (Halloween et la Toussaint, Noël), avec sa force du jour : elle monte vers le grand jour, puis retombe ;
   - le climat du lieu pour ce jour (feuillage, feuilles au sol, neige, brume), qui glisse d'une saison à l'autre ;
   - le soleil du jour (hauteur à midi, durée du jour) et la lune (phase) ;
   - ce que le musée met dans sa cour, ses fenêtres et son hall (le décor), à partir de la force de la fête.
   Une fête ou une saison peut être choisie à la main (réglage, ou ?saison=halloween dans l'adresse) : le choix prime. */
(function (racine, fabrique) {
  var api = fabrique(racine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else racine.Saison = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (racine) {
  "use strict";

  var JOUR = 86400000, RAD = Math.PI / 180;
  var CLE = "yosuljin-saison";
  var SAISONS = ["printemps", "ete", "automne", "hiver"];
  var FETES = ["halloween", "noel"];
  var NOMS = {
    printemps: "Printemps", ete: "Été", automne: "Automne", hiver: "Hiver",
    halloween: "Halloween", noel: "Noël", aucune: "Sans thème de saison"
  };
  // Une fête = une fenêtre de dates (jour local de l'appareil), les points [jour depuis le début, force 0..1] de sa
  // montée et de sa retombée, et le jour de référence quand on la choisit à la main. La fenêtre peut enjamber l'année.
  var DEFINITIONS = {
    // Du 17 octobre au 2 novembre : la Toussaint et le jour des morts font partie de la fête. Le grand jour : le 31.
    halloween: { debut: [10, 17], jours: 17, points: [[0, 0.35], [14, 1], [15, 0.85], [16, 0.6]], reference: [10, 31], saison: "automne" },
    // Du 1er décembre au 6 janvier (l'Épiphanie) : les lumières montent jusqu'au 24, restent jusqu'au 1er janvier.
    noel: { debut: [12, 1], jours: 37, points: [[0, 0.3], [23, 1], [31, 0.9], [36, 0.5]], reference: [12, 24], saison: "hiver" }
  };
  // Les saisons du sud : le fuseau horaire dit de quel côté de l'équateur on est, sans position ni service.
  var SUD = /^(Australia\/|Antarctica\/|America\/(Sao_Paulo|Argentina\/|Buenos_Aires|Cordoba|Mendoza|Catamarca|Jujuy|Santiago|Punta_Arenas|Montevideo|Asuncion|La_Paz|Lima|Cuiaba|Campo_Grande|Bahia|Recife|Maceio|Porto_Velho|Rio_Branco|Noronha|Araguaina|Fortaleza)|Pacific\/(Auckland|Chatham|Fiji|Norfolk|Tongatapu|Apia|Noumea|Tahiti|Efate|Port_Moresby|Rarotonga|Pago_Pago|Niue|Tarawa)|Africa\/(Johannesburg|Maseru|Mbabane|Harare|Lusaka|Maputo|Gaborone|Windhoek|Luanda|Lubumbashi|Blantyre|Lilongwe)|Indian\/(Reunion|Mauritius|Antananarivo|Mayotte|Comoro)|Atlantic\/(Stanley|South_Georgia|St_Helena))/;
  var INVERSE = { printemps: "automne", ete: "hiver", automne: "printemps", hiver: "ete" };

  // ---------- Les instants des saisons (Jean Meeus, Astronomical Algorithms, chap. 27) ----------
  var TERMES = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886],
    [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147],
    [52, 297.17, 150.678], [50, 21.02, 2281.226], [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417],
    [18, 155.12, 67555.328], [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
    [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074]];
  /** L'instant (ms depuis 1970, UTC) de l'équinoxe de mars (k = 0), du solstice de juin (1), de l'équinoxe de septembre (2) ou du solstice de décembre (3). */
  function instant(annee, k) {
    var y = (annee - 2000) / 1000, y2 = y * y, y3 = y2 * y, y4 = y3 * y;
    var jde0 = k === 0 ? 2451623.80984 + 365242.37404 * y + 0.05169 * y2 - 0.00411 * y3 - 0.00057 * y4
      : k === 1 ? 2451716.56767 + 365241.62603 * y + 0.00325 * y2 + 0.00888 * y3 - 0.00030 * y4
      : k === 2 ? 2451810.21715 + 365242.01767 * y - 0.11575 * y2 + 0.00337 * y3 + 0.00078 * y4
      : 2451900.05952 + 365242.74049 * y - 0.06223 * y2 - 0.00823 * y3 + 0.00032 * y4;
    var t = (jde0 - 2451545.0) / 36525, w = 35999.373 * t - 2.47;
    var dl = 1 + 0.0334 * Math.cos(w * RAD) + 0.0007 * Math.cos(2 * w * RAD), s = 0;
    for (var i = 0; i < TERMES.length; i++) s += TERMES[i][0] * Math.cos((TERMES[i][1] + TERMES[i][2] * t) * RAD);
    return (jde0 + 0.00001 * s / dl - 2440587.5) * JOUR;   // l'écart entre temps terrestre et temps universel (~69 s) est négligé
  }

  /** La saison astronomique du nord à cet instant : { id, debut, fin, progression 0..1 }. */
  function saisonDuNord(ms) {
    var a = new Date(ms).getUTCFullYear();
    var bornes = [[instant(a - 1, 3), "hiver"], [instant(a, 0), "printemps"], [instant(a, 1), "ete"], [instant(a, 2), "automne"], [instant(a, 3), "hiver"], [instant(a + 1, 0), "printemps"]];
    for (var i = bornes.length - 2; i >= 0; i--) {
      if (ms >= bornes[i][0]) return { id: bornes[i][1], debut: bornes[i][0], fin: bornes[i + 1][0], progression: (ms - bornes[i][0]) / (bornes[i + 1][0] - bornes[i][0]) };
    }
    return { id: "hiver", debut: bornes[0][0], fin: bornes[1][0], progression: 0 };
  }

  /** « N » ou « S » d'après un fuseau horaire (« Europe/Zurich », « Australia/Sydney »). Sans fuseau lisible : « N ». */
  function hemisphere(fuseau) {
    if (fuseau === undefined) {
      try { fuseau = new Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { fuseau = ""; }
    }
    return typeof fuseau === "string" && SUD.test(fuseau) ? "S" : "N";
  }

  // ---------- Les fêtes ----------
  function jourUtc(a, m, j) { return Date.UTC(a, m - 1, j); }
  /** La fête dont la fenêtre contient ce jour local, avec sa force : { id, jour (depuis le début), force 0..1 } ou null. */
  function feteDuJour(ms) {
    var d = new Date(ms), a = d.getFullYear(), aujourdhui = jourUtc(a, d.getMonth() + 1, d.getDate());
    for (var n = 0; n < FETES.length; n++) {
      var f = DEFINITIONS[FETES[n]];
      for (var dec = 0; dec >= -1; dec--) {   // la fenêtre de cette année, ou celle qui a commencé l'année d'avant
        var debut = jourUtc(a + dec, f.debut[0], f.debut[1]), i = Math.round((aujourdhui - debut) / JOUR);
        if (i >= 0 && i < f.jours) return { id: FETES[n], jour: i, force: forceDuJour(f.points, i) };
      }
    }
    return null;
  }
  function forceDuJour(points, i) {
    if (i <= points[0][0]) return points[0][1];
    for (var k = 1; k < points.length; k++) {
      if (i <= points[k][0]) { var p = points[k - 1], q = points[k]; return p[1] + (q[1] - p[1]) * (i - p[0]) / (q[0] - p[0]); }
    }
    return points[points.length - 1][1];
  }

  // ---------- Le climat du lieu, qui glisse d'une saison à l'autre ----------
  // La position dans l'année astronomique : 0 à l'équinoxe de mars, 1 au solstice de juin, 2 à l'équinoxe de septembre,
  // 3 au solstice de décembre, 4 au mars suivant. Chaque courbe est une suite de points [position, valeur], bouclée.
  // Le cycle d'un arbre de nos latitudes : bourgeons vers le 20 mars, feuilles à moitié le 20 avril, pleines à la mi-mai, tenues
  // jusqu'à l'équinoxe de septembre, puis la chute d'octobre et de novembre ; nus début décembre.
  var COURBES = {
    feuillage:      [[0.0, 0.1], [0.3, 0.35], [0.6, 0.95], [0.8, 1.0], [2.0, 1.0], [2.3, 0.7], [2.6, 0.25], [2.85, 0.03], [3.5, 0.0]],   // la masse de feuilles aux arbres
    teinteFeuilles: [[0.0, 0.0], [2.0, 0.1], [2.3, 0.7], [2.5, 1.0], [2.8, 0.8], [3.5, 0.6]],      // 0 : vert ; 1 : roux
    feuillesAuSol:  [[0.0, 0.1], [0.5, 0.0], [2.0, 0.05], [2.3, 0.5], [2.6, 0.95], [3.0, 0.7], [3.5, 0.3], [3.9, 0.15]],
    neige:          [[2.9, 0.0], [3.0, 0.35], [3.5, 0.5], [3.9, 0.2], [4.0, 0.0]],        // le décor d'hiver, pas la météo
    brume:          [[0.5, 0.15], [1.5, 0.05], [2.3, 0.4], [2.6, 0.5], [3.5, 0.3]]
  };
  function courbe(points, x) {
    var n = points.length, a, b, xa, xb;
    if (x < points[0][0]) { a = points[n - 1]; xa = a[0] - 4; b = points[0]; xb = b[0]; }
    else if (x >= points[n - 1][0]) { a = points[n - 1]; xa = a[0]; b = points[0]; xb = b[0] + 4; }
    else { for (var i = 1; i < n; i++) if (x < points[i][0]) { a = points[i - 1]; xa = a[0]; b = points[i]; xb = b[0]; break; } }
    var u = (x - xa) / (xb - xa);
    return a[1] + (b[1] - a[1]) * u;
  }
  function positionDansLAnnee(ms) {
    var s = saisonDuNord(ms), base = { printemps: 0, ete: 1, automne: 2, hiver: 3 }[s.id];
    return base + s.progression;
  }

  // ---------- Le soleil et la lune ----------
  var LATITUDE_DU_LIEU = 47;   // le musée est à une latitude fixe, celle de la Suisse : c'est un lieu, pas la position du visiteur
  /** Le soleil du jour pour une latitude : déclinaison (degrés), hauteur à midi (degrés), durée du jour (heures). */
  function soleil(ms, latitude) {
    var lat = latitude === undefined ? LATITUDE_DU_LIEU : latitude;
    var debutAnnee = Date.UTC(new Date(ms).getUTCFullYear(), 0, 0), n = (ms - debutAnnee) / JOUR;
    var dec = -23.44 * Math.cos(RAD * 360 / 365 * (n + 10));
    var cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(dec * RAD)) / (Math.cos(lat * RAD) * Math.cos(dec * RAD));
    var heures = cosH >= 1 ? 0 : cosH <= -1 ? 24 : 2 * Math.acos(cosH) / RAD / 15;
    return { declinaison: dec, hauteurMidi: 90 - Math.abs(lat - dec), heuresDeJour: heures };
  }
  var NOUVELLE_LUNE = Date.UTC(2000, 0, 6, 18, 14), MOIS_LUNAIRE = 29.530588853 * JOUR;
  /** La lune : phase 0..1 (0 nouvelle, 0,5 pleine) et part éclairée 0..1. Au demi-jour près : c'est un décor. */
  function lune(ms) {
    var p = (((ms - NOUVELLE_LUNE) / MOIS_LUNAIRE) % 1 + 1) % 1;
    return { phase: p, eclairee: (1 - Math.cos(2 * Math.PI * p)) / 2, croissante: p < 0.5 };
  }

  // ---------- Le décor : ce que le musée met dans ses espaces, d'après la force de la fête ----------
  // Des nombres seulement, jamais d'endroits : le musée les pose d'après son plan (la cour, le jardin, le passage d'entrée,
  // le hall, les fenêtres). La force est celle du jour : 0,35 au début d'Halloween, 1 le 31.
  function decorDe(fete, force, saisonId, climat) {
    var arrondi = function (x) { return Math.max(0, Math.round(x)); };
    if (fete === "halloween") {
      return {
        citrouilles: arrondi(3 + 9 * force),        // creusées, une bougie dedans ; dans la cour, le jardin et au seuil
        bougiesAuxFenetres: arrondi(2 + 10 * force),
        bougiesAuSol: arrondi(4 * force),           // le soir de la Toussaint : des bougies le long du passage
        feuillesAuSol: Math.max(climat.feuillesAuSol, 0.6 * force),
        brume: Math.max(climat.brume, 0.4 + 0.2 * force),
        lueurDesLampes: 0.85 + 0.15 * force          // la lumière des lampes tire vers l'ambre
      };
    }
    if (fete === "noel") {
      var neige = saisonId === "hiver" ? Math.max(climat.neige, 0.75 * force) : 0;
      return {
        sapin: 1,                                   // un vrai sapin dans le hall, ses petites lumières chaudes
        guirlandes: arrondi(2 + 6 * force),         // de la verdure le long de la galerie
        bougiesAuxFenetres: arrondi(3 + 8 * force),
        couronneALaPorte: 1,
        neige: neige,                               // seulement là où c'est l'hiver : au sud de l'équateur, pas de neige à Noël
        brume: Math.max(climat.brume * 0.6, 0.1),
        lueurDesLampes: 0.9 + 0.1 * force
      };
    }
    return {};
  }

  // ---------- Le thème, d'après une date ----------
  var REFERENCE_SAISON = { printemps: [5, 5], ete: [8, 6], automne: [11, 6], hiver: [2, 4] };   // le milieu de chaque saison du nord

  /** Lit « aucune », une saison ou une fête dans un texte ; sinon null. */
  function valide(texte) {
    if (typeof texte !== "string") return null;
    var t = texte.trim().toLowerCase().replace(/é/g, "e").replace(/ë/g, "e").replace(/ô/g, "o");
    if (t === "aucune" || t === "sans" || t === "off" || t === "non") return "aucune";
    if (t === "noel" || t === "noël" || t === "christmas") return "noel";
    if (SAISONS.indexOf(t) >= 0 || FETES.indexOf(t) >= 0) return t;
    return null;
  }

  /**
   * Le thème du jour.
   *   ms : l'instant (par défaut maintenant) ; options.force : « halloween », « noel », une saison ou « aucune » ;
   *   options.hemisphere : « N » ou « S » (sinon d'après le fuseau horaire).
   * Rend { id, saison, fete, forcee, hemisphere, progression, intensite, climat, decor, soleil, lune, nom }.
   * id est ce que la page porte (data-theme) : la fête si une fête est en cours, sinon la saison ; « aucune » sans thème.
   */
  function theme(ms, options) {
    options = options || {};
    if (ms === undefined || ms === null || isNaN(ms)) ms = Date.now();
    var force = valide(options.force), forcee = false, hem = options.hemisphere === "S" ? "S" : options.hemisphere === "N" ? "N" : hemisphere();
    if (force === "aucune") return { id: "aucune", saison: null, fete: null, forcee: true, hemisphere: hem, intensite: 0, climat: null, decor: {}, soleil: soleil(ms), lune: lune(ms), nom: NOMS.aucune };
    if (force) {   // un choix à la main : on regarde le lieu comme un jour de référence de cette fête ou de cette saison
      var d = new Date(ms), a = d.getFullYear(), ref = DEFINITIONS[force] ? DEFINITIONS[force].reference : REFERENCE_SAISON[force];
      ms = new Date(a, ref[0] - 1, ref[1], 12, 0, 0).getTime();
      hem = "N"; forcee = true;
    }
    var nord = saisonDuNord(ms), saison = hem === "S" ? INVERSE[nord.id] : nord.id;
    var fete = feteDuJour(ms);
    if (force && SAISONS.indexOf(force) >= 0) fete = null;   // une saison choisie à la main : sans fête, même un 31 octobre
    var pos = positionDansLAnnee(ms);
    if (hem === "S") pos = (pos + 2) % 4;                    // le climat du sud est celui du nord, décalé d'un demi-tour
    var climat = {};
    for (var nom in COURBES) climat[nom] = Math.max(0, Math.min(1, courbe(COURBES[nom], pos)));
    var progression = hem === "S" ? (nord.progression) : nord.progression;
    var feteId = fete ? fete.id : null, force0 = fete ? fete.force : 0;
    var decor = fete ? decorDe(feteId, force0, saison, climat) : {};
    return {
      id: feteId || saison, saison: saison, fete: feteId, forcee: forcee, hemisphere: hem, progression: progression,
      intensite: force0, climat: climat, decor: decor, soleil: soleil(ms), lune: lune(ms),
      nom: NOMS[feteId || saison]
    };
  }

  // ---------- Dans la page ----------
  /** Ce que dit l'adresse (?saison=halloween) : un identifiant valide ou null. */
  function depuisAdresse(recherche) {
    var m = /(?:^|[?&])saison=([^&#]*)/.exec(recherche || "");
    if (!m) return null;
    try { return valide(decodeURIComponent(m[1])); } catch (e) { return valide(m[1]); }
  }
  /** Le réglage gardé par le navigateur (clé yosuljin-saison) : un identifiant valide, ou null (= automatique). */
  function lireReglage() {
    try { return valide(racine.localStorage.getItem(CLE)); } catch (e) { return null; }
  }
  /** Garde le réglage ; null ou « auto » l'efface (retour à l'automatique). */
  function ecrireReglage(valeur) {
    try {
      var v = valide(valeur);
      if (v) racine.localStorage.setItem(CLE, v); else racine.localStorage.removeItem(CLE);
    } catch (e) {}
  }
  /** Le choix qui compte : l'adresse d'abord (un essai ne change rien au réglage), puis le réglage, sinon rien (automatique). */
  function choix() {
    var adresse = null;
    try { adresse = depuisAdresse(racine.location && racine.location.search); } catch (e) {}
    return adresse || lireReglage();
  }
  /** Le thème de cette visite : celui que boot.js a posé sur la page (l'adresse d'abord, puis le réglage, sinon la date du jour). */
  function courant() { return theme(undefined, { force: choix() }); }
  /** Ce que le musée met dans ses espaces : les nombres du thème de cette visite (voir theme().decor) ; {} sans fête. */
  function decor(ms, options) { return theme(ms, options || { force: choix() }).decor; }
  /** Le palier de la force d'une fête, pour la feuille de style : « 1 » au début de la fête, « 2 » à mi-chemin, « 3 » aux grands jours. */
  function palier(force) { return force < 0.5 ? "1" : force < 0.85 ? "2" : "3"; }
  /** Pose le thème sur la page : data-theme (fête ou saison), data-saison, data-fete, data-force (le palier d'une fête) et --saison-force ; rien pour « aucune ». */
  function appliquer(element, t) {
    var r = element || (racine.document && racine.document.documentElement);
    if (!r) return t;
    t = t || theme(undefined, { force: choix() });
    if (t.id === "aucune") {
      r.removeAttribute("data-theme"); r.removeAttribute("data-saison"); r.removeAttribute("data-fete"); r.removeAttribute("data-force");
      if (r.style && r.style.removeProperty) r.style.removeProperty("--saison-force");
    } else {
      r.setAttribute("data-theme", t.id); r.setAttribute("data-saison", t.saison);
      if (t.fete) { r.setAttribute("data-fete", t.fete); r.setAttribute("data-force", palier(t.intensite)); }
      else { r.removeAttribute("data-fete"); r.removeAttribute("data-force"); }
      if (r.style && r.style.setProperty) r.style.setProperty("--saison-force", t.fete ? t.intensite.toFixed(2) : "0");
    }
    return t;
  }

  return {
    SAISONS: SAISONS, FETES: FETES, NOMS: NOMS, CLE: CLE, LATITUDE_DU_LIEU: LATITUDE_DU_LIEU,
    instant: instant, saisonDuNord: saisonDuNord, hemisphere: hemisphere, feteDuJour: feteDuJour, soleil: soleil, lune: lune,
    theme: theme, valide: valide, depuisAdresse: depuisAdresse, lireReglage: lireReglage, ecrireReglage: ecrireReglage,
    choix: choix, courant: courant, decor: decor, palier: palier, appliquer: appliquer
  };
});
