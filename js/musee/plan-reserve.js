// What the museum's plan says and no module reads yet: the summary, the clock of the visit, the scales, the lots, the skeleton of the moments, the notes
// of the rooms. WRITTEN by _outils/plan/generer-plan.mjs from _outils/plan/plan.json, like plan.js, and loaded on demand (import()) by what reads it:
// the image carries only plan.js (D170 (d) 239).
export const RESERVE = {
  "resume": "Une maison de cour et une grande salle : on entre par huit mètres de pierre basse, on débouche dans un hall haut dont toute une paroi est de verre sur la cour, on passe une petite arche et d'un coup il y a dix mètres et demi de béton, un disque de ciel et la carte de Lumina pas encore allumée. Trois autres façades ferment la cour (une galerie de brique qui compte le jour, des pièces petites et variées, une bibliothèque en nef), et la visite finit dans un jardin, la nuit. Chaque pièce est prête pour ce qui n'est pas encore venu, et le jour passe de pièce en pièce.",
  "temps": {
    "principe": "Une visite est un soir. Elle commence à 16 h 10, le ciel court seize fois plus vite que la montre : le soleil se couche vers 3 min 45, la nuit bleue vient par étapes (6 min 15, puis 9 min), sans qu'on voie le ciel bouger. On arrive vers 18 h 34 dans le jardin, et la nuit y reste. L'heure est celle de la visite (une fonction pure du temps de visite), jamais celle de l'ordinateur : les preuves se rejouent. La pluie vient certains jours, tirée de la date : la visite n'est pas un spectacle réglé. La lampe de la maquette règle l'heure à la main ; ?heure=16.2 et ?temps=pluie|sec fixent tout pour les preuves.",
    "depart": "16:10",
    "vitesse": 16,
    "phases": [{"nom":"fin d'après-midi","de_s":0,"a_s":225,"ciel":"clair, soleil bas à l'ouest-sud-ouest (environ 12°)","effet":"le hall est rasé d'une lumière blanche douce, un peu froide ; le haut de la falaise est le seul endroit doré ; des ellipses de soleil pâle sur les hauts murs d'Aether"},{"nom":"couchant","de_s":225,"a_s":375,"ciel":"soleil couché, ciel orangé","effet":"la falaise s'éteint ; les lampes du hall et de la galerie s'allument d'un coup à 244 s, hors de vue"},{"nom":"heure bleue","de_s":375,"a_s":540,"ciel":"bleu","effet":"la cour est bleue, les fenêtres allumées tombent sur le gravier"},{"nom":"nuit bleue","de_s":540,"a_s":720,"ciel":"bleu-noir, quelques étoiles","effet":"les lampes seules ; la nuit bleue reste"}],
    "pluie": {"regle":"un jour sur trois, tiré de la date ; ?temps=pluie ou ?temps=sec pour les preuves","averse":{"de_s":150,"a_s":270,"ou":"la cour, le disque d'Aether, le verre du hall, le lanterneau de Mondes"},"bruine":{"de_s":510,"a_s":660,"ou":"la cour et le jardin"}},
    "salles_avec_ciel": ["passage (puits de jour et fentes)","hall (verrière, paroi de verre)","aether (disque, deux fentes, haute baie)","cour","galerie (brique ajourée)","mondes (lanterneau)","ecriture (lanterne, bandes hautes)","jeux (fenêtre sur le jardin)","jardin"],
    "sans_ciel": ["vestibule (il reçoit la lumière d'Aether)","photographie (le rouge n'a pas d'heure)"],
    "etapes": [{"de_s":0,"heure":"16:10","ciel":"clair, soleil bas à l'ouest-sud-ouest (environ 12°), lumière blanche douce, un peu froide"},{"de_s":225,"heure":"17:10","ciel":"soleil couché ; le haut de la falaise est le seul endroit doré, puis il s'éteint ; ciel orangé"},{"de_s":375,"heure":"17:50","ciel":"heure bleue : la cour est bleue"},{"de_s":540,"heure":"18:34","ciel":"nuit bleue, quelques étoiles. Cette étape reste : jamais de matin"}],
    "regle_des_etapes": "Le ciel n'avance jamais en continu. Chaque étape se fait en un fondu de vingt secondes, qui ne commence que lorsque aucune fenêtre ni aucun bout de ciel n'est dans le champ de la caméra. Si le ciel reste dans le champ plus de 60 s après l'heure d'une étape, le fondu se fait quand même, sur 90 s, trop lent pour être vu (le hall est presque tout en verre : sans cette règle, le ciel n'y changerait jamais). Seul le banc du ciel, dans Aether, montre le ciel qui avance à vue.",
    "lampes": {"de_s":244,"heure":"17:15","regle":"Un seul « clac » pour le hall et la galerie ensemble, hors du champ de la caméra (même règle que les étapes). Le bureau et la bibliothèque sont allumés dès le départ."},
    "apres_la_fin": "La visite n'a pas de fin : la dernière étape reste (nuit bleue). La bruine s'arrête à 11 min et ne revient pas.",
  },
  "echelles": {
    "oeil_m": 1.62,
    "pas_m": 0.85,
    "marche_m_s": 2,
    "marche_moteur_m_s": 2.5,
    "maquette": "1/20 : un pas fait 4 cm, une porte de 1,8 m fait 9 cm, le vaisseau 52 cm de haut",
  },
  "lots": [
    {"lot":1,"contenu":"Le plan en volumes : murs d'épaisseur propre, portes, fenêtres, plafonds lus de plan.json ; la marche ; AlmaS sur le graphe des portes ; la carte M ; à la fin du lot : le plan marchable en volumes gris, avec Aether à 9, 10,5 et 12 m de haut, publié en privé","taille":"moyenne"},
    {"lot":2,"contenu":"Une lumière de jour cuite à un seul état, l'air de chaque espace, le seuil généralisé à toute paire de pièces","taille":"moyenne"},
    {"lot":3,"contenu":"Le son : sols, réverbérations, fuites par les portes et les fenêtres","taille":"moyenne"},
    {"lot":4,"contenu":"Les oeuvres replacées, les meubles et le décor. On peut s'arrêter ici : un lieu complet, à jour fixe","taille":"moyenne"},
    {"lot":5,"contenu":"L'horloge de visite, le ciel, les trois états de lumière, les lampes qui s'allument","taille":"grande"},
    {"lot":6,"contenu":"Le soleil sur les hauts murs, la poussière, la pluie, la brique ajourée","taille":"grande"},
    {"lot":7,"contenu":"Les gestes : le cadran de la maquette (les toits qu'on soulève : en option)","taille":"moyenne"},
    {"lot":8,"contenu":"Le palier bas : volumes simples, deux états de lumière, pluie au son seul ; au palier 1, la paroi de verre du hall montre la vraie cour, sans détails (sol, quatre murs, ciel), pas une image fixe","taille":"moyenne"},
  ],
  "moments": [
    {"titre":"Le premier regard","salle":"passage","cout":"faible","porteur":true},
    {"titre":"Le titre sur la petite porte","salle":"hall","cout":"moyen","porteur":false},
    {"titre":"La scène du vestibule","salle":"vestibule","cout":"faible","porteur":false},
    {"titre":"Le vaisseau","salle":"aether","cout":"moyen","porteur":true},
    {"titre":"Le nœud éteint","salle":"aether","cout":"faible","porteur":false},
    {"titre":"Le bout de la longue vue","salle":"aether","cout":"faible","porteur":false},
    {"titre":"La falaise qui rougit, puis la maison qui s'allume","salle":"cour","cout":"moyen","porteur":true},
    {"titre":"La porte murée","salle":"cour","cout":"faible","porteur":false},
    {"titre":"L'abri sous l'auvent","salle":"cour","cout":"moyen","porteur":false},
    {"titre":"La brique qui compte le jour","salle":"galerie","cout":"moyen","porteur":false},
    {"titre":"La vue à travers","salle":"hall","cout":"faible","porteur":false},
    {"titre":"Le sas à lumière","salle":"photographie","cout":"faible","porteur":false},
    {"titre":"La maquette qui nous contient","salle":"mondes","cout":"moyen","porteur":true},
    {"titre":"Le panneau d'outils, toutes les places prises","salle":"mondes","cout":"faible","porteur":false},
    {"titre":"Assis devant l'écran","salle":"jeux","cout":"faible","porteur":false},
    {"titre":"Le livre qu'on porte, sous le jubé","salle":"ecriture","cout":"moyen","porteur":true},
    {"titre":"Le second étage","salle":"ecriture","cout":"moyen","porteur":false},
    {"titre":"Le jardin de nuit","salle":"jardin","cout":"faible","porteur":true},
    {"titre":"Une visite, c'est un soir","salle":"cour","cout":"fort","porteur":true},
    {"titre":"L'usure tirée des portes","salle":"hall","cout":"moyen","porteur":false},
  ],
  "son": {
    "regle": "Réverbération de départ : t60 = 0,9 × (V / 190)^0,38, puis réglée à l'oreille. Les murs arrêtent le son, les portes et les fenêtres le laissent passer (la fenêtre : moins 18 dB, assombri ; la brique ajourée : presque entier).",
    "musique": "Une composition par lieu, bâtie sur un seul motif de lieu (et non le même thème transposé). La musique est rare : la part du temps où une phrase sonne reste sous 25 % dans Aether, 20 % au hall, à Mondes, au bureau et à la bibliothèque, 10 % ailleurs ; 0 % dans la chambre noire et dans le jardin. Le piano ne sonne que dans deux lieux (le hall, le bureau), les cordes que dans trois (Aether, Mondes, le bureau). La seule source qu'on voit est une petite radio sur le bureau de Frame, très basse, filtrée (« Veille »). Les pièces voisines ne s'entendent que par leur phrase d'arrivée, à travers l'ouverture.",
    "vie_du_batiment": "Peu, loin, jamais deux fois de suite : les radiateurs de fonte qui tictaquent (galerie, bureau), un tuyau, l'eau dans la descente les jours de pluie, très loin une porte qui se ferme (une ou deux fois par visite). Au départ : le loquet de la porte de la rue, puis la rue coupée net, puis neuf secondes de silence. Les radiateurs qui tictaquent sont à retirer si aucune prise de son n'est trouvée.",
    "par_espace": {"passage":{"lit":"couloir vide, très bas ; la rue assourdie derrière la porte","musique":"« Passage » : deux phrases courtes, rares ; rien pendant les neuf premières secondes"},"hall":{"lit":"grande pièce vide, très bas ; la cour entendue par le verre","musique":"« Seuil » : piano droit seul, une note toutes les deux à cinq secondes"},"vestibule":{"lit":"couloir vide, très bas ; le souffle d'Aether qui monte","musique":"« Passage », très rare"},"aether":{"lit":"souffle grave d'un grand volume ; la ville lointaine à travers le bâtiment ; la pluie sur le disque les jours de pluie","musique":"« Oculus » : verres frottés et altos, sans piano ; la musique se tait quand le film joue (s'il y en a un)"},"cour":{"t60_note":"ciel ouvert : pas de réverbération de salle, un plancher de 0,15 s pour que le mélange reste fini","lit":"vent dans le platane, la ville, la pluie les jours de pluie ; un seul écho, celui du mur d'Aether à cinquante millisecondes","musique":"« seuil-dehors » : une phrase de treize secondes, une fois par passage"},"galerie":{"lit":"couloir vide ; la cour entendue par la brique ajourée","musique":"« Passage »"},"photographie":{"lit":"ventilation profonde, une goutte irrégulière (une toutes les 30 à 90 s, jamais deux fois le même écart), au son seul ; la pièce la plus silencieuse","musique":"aucune : la chambre noire est un lieu de silence"},"mondes":{"lit":"pièce tranquille ; la pluie sur le lanterneau","musique":"« Maquette » : harpe, altos, quelques verres aigus, trois temps"},"jeux":{"lit":"le ventilateur de la tour ; la moquette boit les pas","musique":"« Veille » : piano, pizzicati, un pouls. Elle sort d'une petite radio sur le bureau, très bas, filtrée ; assis au PC, la version pleine"},"ecriture":{"lit":"bibliothèque tranquille ; la pluie sur la lanterne","musique":"« Marge » : se tait quand le livre est tenu"},"jardin":{"t60_note":"ciel ouvert : plancher de 0,15 s","lit":"le vent, une feuille, les gouttes, la ville très loin","musique":"aucune : le jardin est un lieu de silence"}},
  },
  "notes": {
    "passage": "Huit mètres de pierre basse entre la rue et le hall : on y apparaît, la porte de la rue vient de se refermer.",
    "hall": "Un hall haut et étroit, toute une paroi de verre sur la cour ; le titre est sur le mur du fond, à gauche d’une petite arche basse.",
    "vestibule": "Une cellule basse dont tout le mur du fond est ouvert sur Aether comme une scène éclairée.",
    "aether": "Le vaisseau : dix mètres et demi de béton, un disque de ciel décalé, la carte de Lumina au milieu, pas encore allumée.",
    "cour": "Le ciel de la maison : neuf mètres de large, vingt-six de long, quatre façades qui ne se ressemblent pas.",
    "galerie": "Un couloir de brique tourné vers la cour, qui compte le jour en petits carrés ; il dessert Aether, la chambre noire, la maquette et le bureau.",
    "photographie": "La chambre noire, tout en rouge et en noir ; on y entre par une chicane. Six cadres vides, trois cuves, rien n'est encore tiré.",
    "mondes": "L'atelier du maquettiste, sous un lanterneau du nord : le musée entier sur sa table, et la vitrine de Libera.",
    "jeux": "La pièce de travail : un bureau, une chaise, l'écran de Frame seul allumé ; une fenêtre sur le jardin.",
    "ecriture": "La bibliothèque : une nef de dix-huit mètres, deux étages de rayons vides, une lanterne ; le seul livre est au bout opposé au pupitre.",
    "jardin": "Un petit jardin clos derrière la bibliothèque : un cerisier nu, un banc de fer, rien à lire. La place gardée de ce qui n'est pas encore venu.",
  },
};
