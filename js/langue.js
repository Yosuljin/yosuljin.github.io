/* La langue du site : celle du visiteur, qu'il peut changer dans les paramètres.
   Script classique (pas un module) : chaque page le charge dans <head>, avant boot.js, et Node le lit tel quel pour les essais
   (_outils/qa/saisons-langues-2026-11-02/mesure/langue.mjs). Il ne parle à aucun serveur : la langue du navigateur et le réglage
   restent sur l'appareil.

   Les pages sont écrites en français : c'est ce qui est dans le HTML, ce que lit un moteur de recherche, ce que montre le mode LITE
   sans script. Pour une autre langue, ce script charge le dictionnaire langue/<code>.js (écrit par _outils/langue.py d'après les
   traductions de _outils/langue/<code>.json) AVANT que la page se dessine, puis remplace :
   - le contenu des éléments marqués data-t="<empreinte>" (l'empreinte vient du texte français : s'il change, la traduction
     périmée n'est plus utilisée et la page garde son français) ;
   - les attributs listés dans data-ta="aria-label:<empreinte>;title:<empreinte>".
   Les textes que les scripts écrivent eux-mêmes passent par Langue.t(cle, repli français, { n: 3 }). */
(function (racine, fabrique) {
  var api = fabrique(racine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else { racine.Langue = api; api.demarrer(); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (racine) {
  "use strict";

  var CLE = "yosuljin-langue";
  var SOURCE = "fr";
  var LANGUES = ["fr", "en", "zh-Hant"];
  // Chaque langue s'écrit dans sa propre langue, jamais traduite : on la reconnaît toujours.
  var NOMS = { fr: "Français", en: "English", "zh-Hant": "繁體中文" };
  var CHINOIS = /^(zh|yue|cmn|wuu|nan|hak|gan)$/;   // tous écrits en chinois : le site n'a que le chinois traditionnel, le même que ses mots d'ornement

  var dico = null, courante = SOURCE, attente = null;

  /** Une étiquette de langue du navigateur (« fr-CH », « zh_TW », « EN ») : un code du site, ou null si le site ne la parle pas. */
  function normaliser(etiquette) {
    if (typeof etiquette !== "string") return null;
    var base = etiquette.trim().toLowerCase().replace(/_/g, "-").split("-")[0];
    if (base === "fr") return "fr";
    if (base === "en") return "en";
    return CHINOIS.test(base) ? "zh-Hant" : null;
  }
  /**
   * La langue d'après la liste des préférences du navigateur, dans l'ordre : la première que le site parle.
   * Si aucune : l'anglais (la langue que le plus grand nombre lit) ; si le navigateur ne dit rien : le français, la langue du site.
   */
  function depuisNavigateur(liste) {
    if (typeof liste === "string") liste = [liste];
    var dites = [];
    for (var k = 0; liste && k < liste.length; k++) if (typeof liste[k] === "string" && liste[k].trim()) dites.push(liste[k]);
    if (!dites.length) return SOURCE;
    for (var i = 0; i < dites.length; i++) { var c = normaliser(dites[i]); if (c) return c; }
    return "en";
  }
  /** Un code du site ou null : « fr », « en », « zh-Hant » (et leurs variantes d'écriture). */
  function valide(texte) {
    var c = normaliser(texte);
    return c && LANGUES.indexOf(c) >= 0 ? c : null;
  }
  function depuisAdresse(recherche) {
    var m = /(?:^|[?&])lang(?:ue)?=([^&#]*)/.exec(recherche || "");
    if (!m) return null;
    try { return valide(decodeURIComponent(m[1])); } catch (e) { return valide(m[1]); }
  }
  /** Le réglage gardé par le navigateur (clé yosuljin-langue) : un code, ou null (= automatique, d'après le navigateur). */
  function lireReglage() { try { return valide(racine.localStorage.getItem(CLE)); } catch (e) { return null; } }
  /** Garde le réglage ; null efface (retour à l'automatique). */
  function ecrireReglage(code) {
    try { var v = valide(code); if (v) racine.localStorage.setItem(CLE, v); else racine.localStorage.removeItem(CLE); } catch (e) {}
  }
  /** La langue de cette visite : l'adresse (?lang=en, un essai qui ne change rien au réglage), puis le réglage, puis le navigateur. */
  function choisir() {
    var adresse = null, nav = null;
    try { adresse = depuisAdresse(racine.location && racine.location.search); } catch (e) {}
    try { nav = racine.navigator && (racine.navigator.languages && racine.navigator.languages.length ? racine.navigator.languages : racine.navigator.language); } catch (e) {}
    return adresse || lireReglage() || depuisNavigateur(nav);
  }

  /** Ce qu'une traduction a le droit de contenir : les mêmes balises que le français (voir _outils/langue.py, qui le vérifie). */
  var BALISES = /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi;

  // ---------- Le dictionnaire ----------
  /** Appelé par langue/<code>.js : { u: { empreinte: html }, a: { empreinte: texte }, k: { cle: texte } }. */
  function charger(code, donnees) {
    if (code !== courante || !donnees) return;
    dico = { u: donnees.u || {}, a: donnees.a || {}, k: donnees.k || {} };
  }
  /** Le texte d'une clé dans la langue courante, ou le repli (le français écrit dans le code). {n} est remplacé par vars.n. */
  function t(cle, repli, vars) {
    var s = dico && dico.k && Object.prototype.hasOwnProperty.call(dico.k, cle) && typeof dico.k[cle] === "string" ? dico.k[cle] : repli;
    if (vars && typeof s === "string") s = s.replace(/\{(\w+)\}/g, function (m, nom) { return Object.prototype.hasOwnProperty.call(vars, nom) ? String(vars[nom]) : m; });
    return s;
  }

  // ---------- Dans la page ----------
  /** Remplace, dans le document, ce que le dictionnaire traduit. Rend le nombre d'éléments changés. */
  function appliquer(doc) {
    doc = doc || racine.document;
    if (!dico || !doc) return 0;
    var n = 0, i, el, h, v;
    var els = doc.querySelectorAll("[data-t]");
    for (i = 0; i < els.length; i++) {
      el = els[i]; h = el.getAttribute("data-t"); v = dico.u[h];
      if (typeof v === "string" && v) { el.innerHTML = v; n++; }
    }
    els = doc.querySelectorAll("[data-ta]");
    for (i = 0; i < els.length; i++) {
      el = els[i];
      var paires = el.getAttribute("data-ta").split(";");
      for (var j = 0; j < paires.length; j++) {
        var c = paires[j].indexOf(":"); if (c < 0) continue;
        v = dico.a[paires[j].slice(c + 1)];
        if (typeof v === "string" && v) { el.setAttribute(paires[j].slice(0, c), v); n++; }
      }
    }
    serrerPonctuation(doc);
    return n + noteJuridique(doc);
  }
  /**
   * Chinois : la virgule et le point pleine chasse (，。、) sont centrés dans leur case, comme à Taïwan. Sous un titre de cent pixels,
   * ils flottent loin du mot. Dans les titres (h1, h2, h3) on les enveloppe d'un <span class="zh-ponct"> que css/saisons.css rapproche
   * du mot ; le texte, lui, ne change pas. Sans effet dans les autres langues. Rend le nombre de signes enveloppés.
   */
  function serrerPonctuation(doc) {
    if (courante !== "zh-Hant" || !doc.querySelectorAll || !doc.createTextNode || !doc.createElement) return 0;
    var n = 0;
    var marcher = function (noeud) {
      var enfants = Array.prototype.slice.call(noeud.childNodes || []);
      for (var i = 0; i < enfants.length; i++) {
        var c = enfants[i];
        if (c.nodeType === 3) {
          if (!/[。，、]/.test(c.nodeValue) || !c.parentNode) continue;
          var morceaux = c.nodeValue.split(/([。，、])/), parent = c.parentNode;
          for (var j = 0; j < morceaux.length; j++) {
            if (!morceaux[j]) continue;
            var nouveau;
            if (/^[。，、]$/.test(morceaux[j])) { nouveau = doc.createElement("span"); nouveau.className = "zh-ponct"; nouveau.textContent = morceaux[j]; n++; }
            else nouveau = doc.createTextNode(morceaux[j]);
            parent.insertBefore(nouveau, c);
          }
          parent.removeChild(c);
        } else if (c.nodeType === 1 && c.className !== "zh-ponct" && !/^(svg|script|style|code)$/i.test(c.tagName)) marcher(c);
      }
    };
    try {
      var titres = doc.querySelectorAll("h1, h2, h3");
      for (var k = 0; k < titres.length; k++) marcher(titres[k]);
    } catch (e) {}
    return n;
  }
  /**
   * Les pages juridiques sont écrites en français et ne s'écrivent qu'ainsi : traduites, elles disent d'où elles viennent. La note est
   * posée après l'introduction de la page, seulement si le dictionnaire la traduit (sinon rien : on n'écrit pas du français dans une page étrangère).
   */
  function noteJuridique(doc) {
    if (courante === SOURCE || !doc.querySelector || !dico || !dico.k || typeof dico.k["juridique.foi"] !== "string" || !dico.k["juridique.foi"]) return 0;
    var page = doc.querySelector(".legal-page"), intro = page && page.querySelector(".legal-intro");
    if (!intro || !intro.parentNode || page.querySelector(".legal-traduction")) return 0;
    var p = doc.createElement("p");
    p.className = "legal-intro legal-traduction";
    p.textContent = t("juridique.foi", "Cette page est la traduction d’un texte français. La version française fait foi.");
    intro.parentNode.insertBefore(p, intro.nextSibling);
    return 1;
  }

  /** À appeler une fois, dans <head> : choisit la langue, charge son dictionnaire avant le premier dessin, traduit dès que le document est lu. */
  function demarrer() {
    var doc = racine.document;
    if (!doc || !doc.documentElement) return;
    courante = choisir();
    if (courante === SOURCE) return;          // le français est dans la page : rien à faire
    var racineHtml = doc.documentElement, fini = false;
    // Jusqu'à la traduction, la page reste invisible : pas d'éclair de français. Par l'objet style (la politique de sécurité du
    // site refuse un style écrit dans la page, pas celui-ci) : la page ne dépend d'aucune feuille pour se cacher puis se montrer.
    racineHtml.classList.add("langue-attente");
    try { racineHtml.style.visibility = "hidden"; } catch (e) {}
    var terminer = function () {
      if (fini) return; fini = true;
      var n = appliquer(doc);
      if (dico) racineHtml.setAttribute("lang", courante);
      racineHtml.setAttribute("data-langue", dico ? courante : SOURCE);
      racineHtml.classList.remove("langue-attente");
      try { racineHtml.style.visibility = ""; } catch (e) {}
      try { if (attente && racine.clearTimeout) racine.clearTimeout(attente); } catch (e) {}
      try { racine.dispatchEvent(new racine.CustomEvent("yosuljin:langue", { detail: { langue: dico ? courante : SOURCE, remplaces: n } })); } catch (e) {}
    };
    // Le dictionnaire est lu AVANT la suite de la page : un script classique de même origine, écrit dans le flux de la page.
    var script = doc.currentScript, src = script && script.src ? script.src : "";
    var version = (/[?&]v=([^&]+)/.exec(src) || [])[1];
    var base = src ? src.replace(/js\/langue\.js.*$/, "") : "";
    var adresse = base + "langue/" + courante + ".js" + (version ? "?v=" + version : "");
    if (doc.readyState === "loading") {
      try { doc.write('<script src="' + adresse + '"><\/script>'); } catch (e) {}
    } else {          // chargé trop tard pour écrire dans le flux : le dictionnaire arrive à son tour, la page se traduit à son arrivée
      var s = doc.createElement("script"); s.src = adresse;
      s.onload = s.onerror = function () { fini = false; terminer(); };
      (doc.head || racineHtml).appendChild(s);
      return;
    }
    doc.addEventListener("readystatechange", function () { if (doc.readyState === "interactive") terminer(); });   // avant les scripts différés et les modules
    doc.addEventListener("DOMContentLoaded", terminer);
    attente = racine.setTimeout ? racine.setTimeout(terminer, 3000) : null;                                     // filet : un dictionnaire perdu ne cache pas la page
  }

  return {
    SOURCE: SOURCE, LANGUES: LANGUES, NOMS: NOMS, CLE: CLE,
    normaliser: normaliser, depuisNavigateur: depuisNavigateur, valide: valide, depuisAdresse: depuisAdresse,
    lireReglage: lireReglage, ecrireReglage: ecrireReglage, choisir: choisir,
    charger: charger, t: t, appliquer: appliquer, demarrer: demarrer, BALISES: BALISES,
    courante: function () { return courante; },
    // pour les essais de Node : remet le module à l'état initial avec une langue donnée
    _regler: function (code, donnees) { courante = code; dico = donnees ? { u: donnees.u || {}, a: donnees.a || {}, k: donnees.k || {} } : null; }
  };
});
