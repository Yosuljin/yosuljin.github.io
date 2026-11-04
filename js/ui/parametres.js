/* Le panneau des paramètres : la langue et la saison, dans la barre du haut de chaque page.
   Script classique (pas un module), à charger avec `defer` après js/saison.js et js/langue.js (ils ne sont pas obligatoires :
   sans eux, le panneau écrit lui-même les deux valeurs). Node le lit tel quel pour ses essais
   (_outils/qa/saisons-langues-2026-11-02/mesure/parametres.mjs, avec un faux document).

   Il s'ajoute tout seul à la barre existante (.topbar, .brand-cluster) : un petit bouton, qui ouvre un panneau à deux réglages.
   Choisir une valeur la garde (yosuljin-langue, yosuljin-saison) puis recharge la page : la langue se charge avant le premier dessin
   et la saison se pose avant lui (js/boot.js), c'est donc la seule façon de n'avoir ni éclair ni demi-changement.
   Si le navigateur refuse de garder la valeur (fenêtre privée, stockage bloqué), le choix passe par l'adresse (?lang=en, ?saison=noel) :
   la page courante le respecte, et le panneau marche quand même. */
(function (racine, fabrique) {
  var api = fabrique(racine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else { racine.Parametres = api; api.demarrer(); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (racine) {
  "use strict";

  var CLES = { langue: "yosuljin-langue", saison: "yosuljin-saison" };
  var PARAMETRES_ADRESSE = { langue: ["lang", "langue"], saison: ["saison"] };

  // Les textes passent par Langue.t quand js/langue.js est là ; sinon le français écrit ici.
  var traducteur;   // celui du panneau monté (les essais en donnent un) ; sinon celui de la fenêtre
  function t(cle, repli) {
    var L = traducteur !== undefined ? traducteur : racine.Langue;
    return L && typeof L.t === "function" ? L.t(cle, repli) : repli;
  }

  /** Les réglages offerts : chaque libellé a sa clé de traduction. Les noms des langues restent dans leur langue. */
  function options() {
    return {
      langue: [
        { valeur: "auto", texte: t("param.auto", "Automatique") },
        { valeur: "fr", texte: "Français", lang: "fr" },
        { valeur: "en", texte: "English", lang: "en" },
        { valeur: "zh-Hant", texte: "繁體中文", lang: "zh-Hant" }
      ],
      saison: [
        { valeur: "auto", texte: t("param.auto", "Automatique") },
        { valeur: "aucune", texte: t("param.saison.aucune", "Aucune") },
        { valeur: "halloween", texte: t("param.saison.halloween", "Halloween") },
        { valeur: "noel", texte: t("param.saison.noel", "Noël") },
        { valeur: "printemps", texte: t("param.saison.printemps", "Printemps") },
        { valeur: "ete", texte: t("param.saison.ete", "Été") },
        { valeur: "automne", texte: t("param.saison.automne", "Automne") },
        { valeur: "hiver", texte: t("param.saison.hiver", "Hiver") }
      ]
    };
  }

  // ---------- Ce qui est choisi, et ce qui s'écrit ----------
  function valide(groupe, env, texte) {
    var m = groupe === "langue" ? env.Langue : env.Saison;
    if (m && typeof m.valide === "function") return m.valide(texte);
    return null;
  }
  function paramAdresse(groupe, env) {
    var rech = env.location && env.location.search || "";
    var noms = PARAMETRES_ADRESSE[groupe];
    for (var i = 0; i < noms.length; i++) {
      var m = new RegExp("(?:^|[?&])" + noms[i] + "=([^&#]*)").exec(rech);
      if (m) { var v; try { v = decodeURIComponent(m[1]); } catch (e) { v = m[1]; } return valide(groupe, env, v); }
    }
    return null;
  }
  function lireDirect(groupe, env) {
    try { return env.storage.getItem(CLES[groupe]); } catch (e) { return null; }
  }
  /** Le réglage que la page montre : l'adresse d'abord (un essai), puis le réglage gardé, sinon « auto ». */
  function reglageActuel(groupe, env) {
    var adresse = paramAdresse(groupe, env);
    if (adresse) return adresse;
    var m = groupe === "langue" ? env.Langue : env.Saison, v = null;
    if (m && typeof m.lireReglage === "function") v = m.lireReglage();
    else v = valide(groupe, env, lireDirect(groupe, env));
    return v || "auto";
  }
  /** Garde le réglage (« auto » l'efface). Rend vrai si le navigateur l'a gardé, faux s'il a refusé. */
  function garder(groupe, valeur, env) {
    var m = groupe === "langue" ? env.Langue : env.Saison;
    var v = valeur === "auto" ? null : valeur;
    try {
      if (m && typeof m.ecrireReglage === "function") m.ecrireReglage(v);
      else if (v) env.storage.setItem(CLES[groupe], v);
      else env.storage.removeItem(CLES[groupe]);
    } catch (e) {}
    return (reglageGarde(groupe, env) || "auto") === valeur;
  }
  function reglageGarde(groupe, env) {
    var m = groupe === "langue" ? env.Langue : env.Saison;
    if (m && typeof m.lireReglage === "function") return m.lireReglage();
    return valide(groupe, env, lireDirect(groupe, env));
  }

  /**
   * Recharge la page avec le choix. L'adresse d'une visite d'essai (?saison=halloween) l'emporterait sur le réglage : elle est retirée.
   * Si le choix n'a pas pu être gardé, il passe par l'adresse, pour cette page au moins.
   */
  function recharger(groupe, valeur, gardee, env) {
    var loc = env.location, url;
    try { url = new URL(loc.href); } catch (e) { loc.reload(); return; }
    var avant = url.search;
    PARAMETRES_ADRESSE[groupe].forEach(function (n) { url.searchParams.delete(n); });   // les autres réglages en essai restent dans l'adresse
    if (!gardee && valeur !== "auto") url.searchParams.set(PARAMETRES_ADRESSE[groupe][0], valeur);
    if (url.search === avant) loc.reload(); else loc.replace(url.toString());
  }

  /** Un choix : le garde puis recharge. Rien ne change si c'est déjà le réglage et que l'adresse ne dit rien. */
  function choisir(groupe, valeur, env) {
    var actuel = reglageActuel(groupe, env), enEssai = !!paramAdresse(groupe, env);
    if (valeur === actuel && !enEssai) return false;
    var gardee = garder(groupe, valeur, env);
    recharger(groupe, valeur, gardee, env);
    return true;
  }

  // ---------- Le panneau ----------
  function creer(doc, balise, classe, attrs, texte) {
    var el = doc.createElement(balise);
    if (classe) el.setAttribute("class", classe);
    if (attrs) for (var k in attrs) el.setAttribute(k, attrs[k]);
    if (texte !== undefined) el.textContent = texte;
    return el;
  }
  var compteur = 0;

  function construireIcone(doc) {
    var icone = creer(doc, "span", "reglages-icone", { "aria-hidden": "true" });
    icone.appendChild(creer(doc, "i")); icone.appendChild(creer(doc, "i"));
    return icone;
  }

  /** Remplit le panneau : titre, les deux groupes d'options, la note. Appelé à la construction et quand la langue arrive plus tard. */
  function remplir(etat) {
    var doc = etat.doc, env = etat.env, panneau = etat.panneau;
    while (panneau.children && panneau.children.length) panneau.removeChild(panneau.children[0]);
    var id = etat.id;
    var titre = creer(doc, "p", "reglages-titre", { id: id + "-titre" }, t("param.titre", "Paramètres"));
    panneau.appendChild(titre);
    panneau.setAttribute("aria-labelledby", id + "-titre");
    var liste = options(), noms = { langue: t("param.langue", "Langue"), saison: t("param.saison", "Saison") };
    etat.options = [];
    ["langue", "saison"].forEach(function (groupe) {
      var courant = reglageActuel(groupe, env);
      var bloc = creer(doc, "div", "reglages-groupe", { role: "group", "aria-labelledby": id + "-" + groupe });
      bloc.appendChild(creer(doc, "span", "reglages-etiquette", { id: id + "-" + groupe }, noms[groupe]));
      var choix = creer(doc, "div", "reglages-choix");
      liste[groupe].forEach(function (o) {
        var b = creer(doc, "button", "reglages-option", { type: "button", "data-groupe": groupe, "data-valeur": o.valeur, "aria-pressed": o.valeur === courant ? "true" : "false" }, o.texte);
        if (o.lang) b.setAttribute("lang", o.lang);
        b.addEventListener("click", function () { if (choisir(groupe, o.valeur, env)) fermer(etat, false); else fermer(etat, true); });
        choix.appendChild(b);
        etat.options.push(b);
      });
      bloc.appendChild(choix);
      panneau.appendChild(bloc);
    });
    panneau.appendChild(creer(doc, "p", "reglages-note", null, t("param.note", "Le choix reste sur cet appareil. La page se recharge pour le prendre en compte.")));
    etat.bouton.setAttribute("aria-label", t("param.bouton", "Paramètres"));
    etat.bouton.setAttribute("title", t("param.bouton", "Paramètres"));
  }

  function ouvert(etat) { return !etat.panneau.hasAttribute("hidden"); }
  /**
   * Sur ordinateur, le panneau s'ouvre sous son bouton, sans sortir de l'écran. Au téléphone (700 px et moins) c'est une feuille collée au
   * bas de l'écran : la feuille de style l'impose (left et top en !important), rien à faire ici.
   */
  function placer(etat) {
    var p = etat.panneau, b = etat.bouton;
    try {
      if (!p.style) return;
      p.style.left = ""; p.style.top = "";
      if (typeof b.getBoundingClientRect !== "function" || typeof p.getBoundingClientRect !== "function") return;
      var fen = (etat.doc && etat.doc.defaultView) || racine, vw = fen.innerWidth;
      var rb = b.getBoundingClientRect(), largeur = p.getBoundingClientRect().width;
      if (!vw || !largeur) return;
      var marge = 16, gauche = Math.max(marge, Math.min(rb.left, vw - largeur - marge));
      p.style.left = Math.round(gauche) + "px";
      p.style.top = Math.round(rb.bottom + 10) + "px";
    } catch (e) {}
  }
  function ouvrir(etat) {
    if (ouvert(etat)) return;
    remplir(etat);   // l'état des réglages au moment d'ouvrir : rien n'est périmé
    etat.panneau.removeAttribute("hidden");
    placer(etat);
    etat.bouton.setAttribute("aria-expanded", "true");
    var premier = etat.options[0];
    if (premier && premier.focus) premier.focus();
  }
  /** Ferme le panneau ; rend le focus au bouton si on le demande (Échap, choix déjà fait), pas quand on clique ailleurs. */
  function fermer(etat, rendreLeFocus) {
    if (!ouvert(etat)) return;
    etat.panneau.setAttribute("hidden", "");
    etat.bouton.setAttribute("aria-expanded", "false");
    if (rendreLeFocus && etat.bouton.focus) etat.bouton.focus();
  }

  /**
   * Monte le bouton et le panneau dans la barre de ce document. env : { Saison, Langue, location, storage } (par défaut ceux de la fenêtre).
   * Rend l'état du panneau, ou null si la page n'a pas de barre.
   */
  function monter(doc, env) {
    if (!doc || !doc.querySelector) return null;
    env = env || {};
    env = {
      Saison: env.Saison !== undefined ? env.Saison : racine.Saison,
      Langue: env.Langue !== undefined ? env.Langue : racine.Langue,
      location: env.location || racine.location,
      storage: env.storage !== undefined ? env.storage : (function () { try { return racine.localStorage; } catch (e) { return null; } })()
    };
    traducteur = env.Langue;
    var deja = doc.querySelector("[data-reglages-toggle]");
    if (deja) return deja.__reglages || null;
    var barre = doc.querySelector(".topbar");
    if (!barre) return null;
    var reste = doc.querySelector(".reglages-panneau");   // un panneau resté seul quand la traduction a réécrit la barre
    if (reste && reste.parentNode) reste.parentNode.removeChild(reste);
    var grappe = doc.querySelector(".brand-cluster");
    var id = "reglages-" + (++compteur);
    var bouton = creer(doc, "button", "reglages-toggle", { type: "button", "data-reglages-toggle": "", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": id });
    bouton.appendChild(construireIcone(doc));
    var panneau = creer(doc, "div", "reglages-panneau", { id: id, role: "dialog", hidden: "" });
    var etat = { doc: doc, env: env, id: id, bouton: bouton, panneau: panneau, options: [] };
    bouton.__reglages = etat;
    remplir(etat);

    bouton.addEventListener("click", function () { if (ouvert(etat)) fermer(etat, true); else ouvrir(etat); });
    // Échap ferme et rend le focus ; un clic ailleurs ferme ; le focus qui sort du panneau (Tab) le ferme aussi.
    doc.addEventListener("keydown", function (e) {
      if (e && (e.key === "Escape" || e.key === "Esc") && ouvert(etat)) { fermer(etat, true); }
    });
    doc.addEventListener("click", function (e) {
      if (!ouvert(etat) || !e || !e.target) return;
      if (dedans(e.target, panneau) || dedans(e.target, bouton)) return;
      fermer(etat, false);
    });
    var sortie = function (e) {
      var vers = e && e.relatedTarget;
      if (ouvert(etat) && vers && !dedans(vers, panneau) && !dedans(vers, bouton)) fermer(etat, false);
    };
    panneau.addEventListener("focusout", sortie);
    // La fenêtre change de taille (on tourne le téléphone) : le panneau reprend sa place sous le bouton.
    try { if (doc.defaultView && doc.defaultView.addEventListener) doc.defaultView.addEventListener("resize", function () { if (ouvert(etat)) placer(etat); }); } catch (e) {}

    // Le panneau suit le bouton dans le DOM : la touche Tab passe du bouton à ses options.
    var hote = grappe || barre;
    hote.appendChild(bouton);
    hote.appendChild(panneau);
    return etat;
  }
  function dedans(el, parent) {
    for (var n = el; n; n = n.parentNode) if (n === parent) return true;
    return false;
  }

  /** À appeler une fois (fen : la fenêtre, par défaut la vraie) : monte le panneau dès que la barre existe, et le remet si la traduction réécrit la barre. */
  function demarrer(fen) {
    fen = fen || racine;
    var doc = fen.document;
    if (!doc) return;
    var env = function () {
      var stock = null;
      try { stock = fen.localStorage; } catch (e) {}
      return { Saison: fen.Saison, Langue: fen.Langue, location: fen.location, storage: stock };
    };
    var lancer = function () { monter(doc, env()); };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", lancer, { once: true });
    else lancer();
    // La traduction peut arriver plus tard (le filet de 3 s de js/langue.js) et réécrire la barre : on remonte, dans la bonne langue.
    try {
      fen.addEventListener("yosuljin:langue", function () {
        var vieux = doc.querySelector("[data-reglages-toggle]");
        if (vieux && vieux.__reglages) { fermer(vieux.__reglages, false); remplir(vieux.__reglages); return; }
        lancer();
      });
    } catch (e) {}
  }

  return {
    CLES: CLES, options: options, reglageActuel: reglageActuel, garder: garder, choisir: choisir, recharger: recharger,
    monter: monter, ouvrir: ouvrir, fermer: fermer, ouvert: ouvert, demarrer: demarrer
  };
});
