// The museum's building (D168, D169, D170 (d) 290): its rooms, walls and doors, its exhibits, and what AlmaS says in it. Data only:
// the drawing (rendu.js), the walk (marche.js), the guide (almas.js) and the page (musee.js) read it.
// Units are metres: x to the east, z to the south, y up, the floor at y = 0.
// The plan is no longer written here: it is plan.js (written from _outils/plan/plan.json), and plan-derive.js works out what it does
// not say (the walls from the rooms' edges, the doors' two sides, the graph of the rooms). This file lifts the result into the shapes
// the modules have always read, so that a module that is not generalised yet goes on working on any plan: SALLES, MURS (centre lines
// [x0, z0, x1, z1]), PORTES (a door between two rooms: `vers` is the room it leads to, `hall` the point a step before it, on the side
// of the room it leaves, `salle` the point a step after it), ARRIVEES, MEUBLES, OEUVRES, CARTE, MAQUETTE, PAROLES. What a plan can
// say and the old shapes cannot is added beside them: FENETRES, VERRIERES, DECOR, REPERES, ENTREE, PARCOURS, GRAPHE, and the
// per-wall thickness (MURS_DETAIL), the rectangles that stop the walk (RECTS_MARCHE, BLOQUANTS).
// Today's plan is the prototype's (D169 (b) 3): the hall in the middle, Aether ahead of it, Game Development and Mondes on its
// right, Photographie and Écriture on its left. No way out (D169 (b) 2): the site's menu stays at the top.
import { PLAN } from "./plan.js?v=20261103-r1";
import { deriver } from "./plan-derive.js?v=20261103-r1";
import { localiser } from "./textes.js?v=20261103-r1";

export const MURS_HAUT = 4.2;   // the walls' height, where a module does not read the room's (lieu.js does)
export const EPAISSEUR = 0.3;   // a wall's thickness, where a module does not read the wall's (marche.js does: MURS_DETAIL)
export const PORTE_HAUT = 2.9;  // the doors' lintel

/** The plan worked out: see plan-derive.js (deriver). */
// The plan's words (names of rooms and works, signs, verbs) in the visitor's language (textes.js): French, the plan itself.
const PLAN_L = localiser(PLAN);
export const DERIVE = deriver(PLAN_L);

const sans = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const COULEUR_LUMIERE = { rouge: "#ff3a2a" };   // the darkroom's red: a room's light, when it is another than the lamps'

// Rooms: their floor (x0..x1, z0..z1), their hue (a token of styles.css 02 — the plan, the chips), the light they are lit with when
// it is another (the darkroom's red), what their door says, their page in the readable site. Beside them, what the plan adds: the
// kind (contenu | transit | exterieur), the ceiling's height `h` (an open-air space has none: the height is its reference), the
// thickness of its walls, its floor, the kind of light it has (`ambiance`).
export const SALLES = DERIVE.salles.map(s => ({
  ...sans({ id: s.id, nom: s.nom, court: s.court, x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, teinte: s.teinte, lumiere: COULEUR_LUMIERE[s.lumiere], sous: s.sous, page: s.page }),
  ouverte: true, ...sans({ genre: s.genre, h: s.h, mur: s.mur, sol: s.sol, ambiance: s.lumiere, plafond: s.plafond, murs_matiere: s.murs_matiere, air: DERIVE.air?.[s.id] }),
}));

// Is this plan the one of today? A simple test, a signature of its rooms' rectangles, its doors, its numbers of windows, skylights, cloisons and
// decor, and the names of its furniture (a plan with today's rooms and one more door is not today's): the modules of the lot of the tier 2 (rendu-lieu.js, eclairage.js,
// enseignes.js) and the hand-made furniture of rendu.js are written for it alone and are not read from the plan; tier 0 draws any other
// plan from the data (rendu-plan.js), and paliers.js keeps tier 0 for it. To drop when the drawing by packets reads the plan (D170 (d) 295).
export const SIGNATURE_AUJOURDHUI = "hall:-8:0:8:12|aether:-12:-22:12:0|jeux:8:0:17:6.2|mondes:8:6.2:17:13|photographie:-17:0:-8:6.2|ecriture:-17:6.2:-8:13#aether:hall:aether:-2:0:2:0:arche|jeux:hall:jeux:8:2.1:8:4.1:arche|mondes:hall:mondes:8:8.6:8:10.6:arche|photographie:hall:photographie:-8:2.1:-8:4.1:arche|ecriture:hall:ecriture:-8:8.6:-8:10.6:arche#f0v0c0d0mbureau,tour,table,paillasse,rayonsO,rayonsS,rayonsN";
export const SIGNATURE = () => SALLES.map(s => [s.id, s.x0, s.z0, s.x1, s.z1].join(":")).join("|") + "#" + DERIVE.portes.map(p => [p.id, p.de, p.vers, p.x0, p.z0, p.x1, p.z1, p.type].join(":")).join("|")
  + "#f" + DERIVE.fenetres.length + "v" + DERIVE.verrieres.length + "c" + DERIVE.cloisons.length + "d" + DERIVE.decor.length + "m" + Object.keys(DERIVE.meubles).join(",");
export const PLAN_D_AUJOURDHUI = SIGNATURE() === SIGNATURE_AUJOURDHUI;

/** The room a point is in (the first that holds it: on a door's line, the first of the plan). */
export const salleEn = (x, z) => SALLES.find(s => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) || null;

// Walls, as centre lines [x0, z0, x1, z1]; the gaps between them are the doors. MURS_DETAIL says the same walls with what a line
// cannot: { axe, c, a, b, e (thickness), haut (height), salles (the rooms on either side), seg }, in the same order.
export const MURS = DERIVE.murs.map(m => [...m.seg]);
export const MURS_DETAIL = DERIVE.murs;

// Doors, each between two rooms (all open): `vers` is the room it leads to, `hall` and `salle` the points a step before and after
// it, on each side: the way through it (almas.js). The graph (GRAPHE.portes, in the same order) has the rest: both rooms, the normal.
export const PORTES = DERIVE.portes.map(p => ({ id: p.id, vers: p.vers, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, ouverte: true, hall: [...p.avant], salle: [...p.apres] }));

// Windows (panes: one sees through, one does not pass), skylights, the cloisons, the decor, the landmarks, the way in, the guided visit.
export const FENETRES = DERIVE.fenetres;
export const VERRIERES = DERIVE.verrieres;
export const CLOISONS = DERIVE.cloisons;
export const DECOR = DERIVE.decor;
export const REPERES = DERIVE.reperes;
export const ENTREE = { ...PLAN.entree };
export const PARCOURS = [...DERIVE.parcours];
export const BORNES = DERIVE.bornes;
/** The graph of the rooms: { ids, voisins, rang, profondeur, distances, connexe, boucles, portes (the doors with both sides) }. */
export const GRAPHE = { ...DERIVE.graphe, portes: DERIVE.portes };

// What stops the walk: the rectangles of the walls (cut by the doors only: a window stops a visitor) and of the cloisons; those of
// the furniture and of the decor that blocks.
export const RECTS_MARCHE = DERIVE.rectsMarche;
export const BLOQUANTS = DERIVE.bloquants;

// Where one arrives: the hall, facing the Aether door; each room just past its door, facing in (the plan, the chips,
// a link #salle). `cap` is the yaw: 0 looks north, π/2 west, -π/2 east.
export const ARRIVEES = Object.fromEntries(Object.entries(DERIVE.arrivees).map(([id, a]) => [id, { ...a }]));

// Furniture that stops the walk, as rectangles [x0, z0, x1, z1] (the drawing has their shapes, rendu.js).
export const MEUBLES = Object.fromEntries(Object.entries(DERIVE.meubles).map(([nom, r]) => [nom, [...r]]));

// The exhibits. `contenu` names what an exhibit opens in its room's page (`page`, aether.html when unsaid): the page
// stays the source, the room stages it. A showcase faces `face` (the Aether map when unsaid); a panel or a frame
// faces (nx, nz). `r` is what stops the walk around it (none for what hangs on a wall).
export const OEUVRES = PLAN_L.oeuvres.map(o => ({ ...o }));

// The map in the middle of the Aether room: the nodes and links of the page's map (aether.html, .aether-graph), lifted
// into space. Coordinates are the SVG's (1000 × 660), Lumina at (500, 300); `kind` is its node class there.
export const CARTE = {
  noeuds: [
    { id: "lumina", x: 500, y: 300, kind: "core" }, { id: "reminiscence", x: 500, y: 96, kind: "future" },
    { id: "la-lumina", x: 290, y: 172, kind: "noyau" }, { id: "furu", x: 710, y: 172, kind: "code" },
    { id: "thehive", x: 500, y: 480, kind: "code" }, { id: "memoria", x: 205, y: 336, kind: "inscrit" },
    { id: "almas", x: 340, y: 580, kind: "code" }, { id: "greffe", x: 660, y: 580, kind: "code" },
    { id: "lucarne", x: 160, y: 572, kind: "code" }, { id: "net", x: 795, y: 336, kind: "code" },
    { id: "lara", x: 890, y: 452, kind: "vision" }, { id: "reseau", x: 112, y: 214, kind: "vision" },
  ],
  liens: [
    ["lumina", "la-lumina"], ["lumina", "furu"], ["lumina", "reminiscence"], ["lumina", "thehive"], ["memoria", "thehive"],
    ["la-lumina", "memoria"], ["almas", "greffe"], ["lucarne", "almas"], ["almas", "furu"],
  ],
};

// The model of the museum in the Mondes room: the building on its table, at the plan's own scale (1 / 20 for the final plan) or else the largest
// 1 / n that fits the table (plan-derive.js); 1/16 for today's plan (rendu.js draws it; the visitor and AlmaS move on it). (ox, oz) is the
// building's middle that stands on the table's middle: the plan says it (`maquette.centre`), else the middle of the rooms. `table` is the table
// the model stands on (its rectangle and its sides), `emprise_m` the model's footprint at that scale, the outside of its walls included (the plan's
// 1.77 x 2.83 m on a 2.2 x 3.4 m table), `marges_m` what is left round it. The code builds the model from the plan (rendu-plan.js, D170 (d) 262).
const MQ = DERIVE.maquette, MQ_PLAN = PLAN.maquette || {};
const fini = v => typeof v === "number" && Number.isFinite(v);
const CENTRE = MQ_PLAN.centre && fini(MQ_PLAN.centre.ox) && fini(MQ_PLAN.centre.oz) ? MQ_PLAN.centre : { ox: MQ.ox, oz: MQ.oz };
const RECT_TABLE = Object.values(DERIVE.meubles).find(r => fini(MQ.x) && fini(MQ.z) && MQ.x >= r[0] && MQ.x <= r[2] && MQ.z >= r[1] && MQ.z <= r[3]) || null;
const DEHORS = (() => {      // the outside of the walls: the walls' ends and their half thickness
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const m of DERIVE.murs) { const [ax, az, bx, bz] = m.seg, e = m.e / 2; x0 = Math.min(x0, ax - e, bx - e); z0 = Math.min(z0, az - e, bz - e); x1 = Math.max(x1, ax + e, bx + e); z1 = Math.max(z1, az + e, bz + e); }
  return Number.isFinite(x0) ? { x0, z0, x1, z1 } : { x0: DERIVE.bornes.x0, z0: DERIVE.bornes.z0, x1: DERIVE.bornes.x1, z1: DERIVE.bornes.z1 };
})();
const EMPRISE = { largeur: (DEHORS.x1 - DEHORS.x0) * MQ.echelle, profondeur: (DEHORS.z1 - DEHORS.z0) * MQ.echelle };
export const MAQUETTE = {
  cx: MQ.x, cz: MQ.z, y: MQ.hauteur, echelle: MQ.echelle, ox: CENTRE.ox, oz: CENTRE.oz, centre: { ox: CENTRE.ox, oz: CENTRE.oz },
  table: RECT_TABLE ? { rect: [...RECT_TABLE], l: RECT_TABLE[2] - RECT_TABLE[0], p: RECT_TABLE[3] - RECT_TABLE[1] } : null,
  emprise_m: EMPRISE,
  marges_m: RECT_TABLE ? { est_ouest: (RECT_TABLE[2] - RECT_TABLE[0] - EMPRISE.largeur) / 2, nord_sud: (RECT_TABLE[3] - RECT_TABLE[1] - EMPRISE.profondeur) / 2 } : null,
};
export const enMaquette = (x, z) => [MAQUETTE.cx + (x - MAQUETTE.ox) * MAQUETTE.echelle, MAQUETTE.cz + (z - MAQUETTE.oz) * MAQUETTE.echelle];

// What AlmaS says: Mandarin in simplified characters (`zh`: the text her recordings were made from, voix/index.json compares it: never changed),
// heard through the recording or the browser's voice; written for the visitor in their own language: `fr`, `en`, and `zht` (the same Mandarin in
// traditional characters). The subtitle shows the line of the visitor's language (almas.js). `tactile` replaces the line on a touch screen.
// Written by the coordination, to be read again by her.
// The lines that describe the layout (`hall` says where each room is) are those of today's plan: they are rewritten, and recorded
// again (voix/index.json holds the text each recording was made from), only when the plan changes, never before.
export const PAROLES = {
  bienvenue: { zh: "欢迎来到 Yosuljin 的博物馆。我是 AlmaS，你的向导。", en: "Welcome to Yosuljin’s museum. I’m AlmaS, your guide.",
    fr: "Bienvenue dans le musée de Yosuljin. Je suis AlmaS, votre guide.", zht: "歡迎來到 Yosuljin 的博物館。我是 AlmaS，你的嚮導。" },
  commandes: {
    zh: "用 ZQSD 或 WASD 键，或方向键走路，用鼠标看四周。按 M 打开平面图。", en: "Walk with ZQSD or WASD, or the arrow keys; look around with the mouse. Press M for the floor plan.",
    fr: "Marchez avec ZQSD ou WASD, ou avec les flèches ; regardez autour de vous à la souris. Appuyez sur M pour le plan.", zht: "用 ZQSD 或 WASD 鍵，或方向鍵走路，用滑鼠看四周。按 M 開啟平面圖。",
    tactile: { zh: "用左边的摇杆走路，在右边滑动看四周。平面图一直在上面。", en: "Walk with the stick on the left; swipe on the right to look around. The floor plan is always up top.",
      fr: "Marchez avec le joystick à gauche ; glissez à droite pour regarder autour de vous. Le plan reste toujours en haut.", zht: "用左邊的搖桿走路，在右邊滑動看四周。平面圖一直在上面。" },
  },
  // The hall's words: those the plan writes (`almas.phrase_du_hall`, « La maison qui attend »: from the hall one looks north, the court is on the right; D170 (d) 267, 281),
  // else the line of the first plan (the prototype's layout), which a plan with no line of its own keeps. The plan carries Mandarin and English only: the French and the
  // traditional line of the plan of today are here, and a plan may bring its own (`fr`, `zht`). The recording of the plan's line is to be made again (voix/index.json).
  hall: PLAN.almas?.phrase_du_hall?.zh && PLAN.almas.phrase_du_hall.en ? { zh: PLAN.almas.phrase_du_hall.zh, en: PLAN.almas.phrase_du_hall.en,
      fr: PLAN.almas.phrase_du_hall.fr || "En face, la porte basse mène à Aether, le seul projet Sentience de Yosuljin pour l’instant. À droite, derrière la vitre, la cour ; de l’autre côté, la galerie mène à Game Development, Mondes et Photographie, et Écriture est à l’autre bout de la cour.",
      zht: PLAN.almas.phrase_du_hall.zht || "前面的矮門通向 Aether，Yosuljin 目前唯一的 Sentience 專案。右邊隔著玻璃是庭院；穿過庭院，走廊通向 Game Development、Mondes 和 Photographie，Écriture 在庭院的另一頭。" }
    : { zh: "前面是 Aether，Yosuljin 目前唯一的 Sentience 项目。右边是 Game Development 和 Mondes，左边是 Photographie 和 Écriture。",
      en: "Ahead is Aether, Yosuljin’s only Sentience project for now. To the right, Game Development and Mondes; to the left, Photographie and Écriture.",
      fr: "En face, Aether, le seul projet Sentience de Yosuljin pour l’instant. À droite, Game Development et Mondes ; à gauche, Photographie et Écriture.",
      zht: "前面是 Aether，Yosuljin 目前唯一的 Sentience 專案。右邊是 Game Development 和 Mondes，左邊是 Photographie 和 Écriture。" },
  aether: {
    zh: "这里是 Aether。中间是 Lumina 的地图：Lumina 还没有被点亮。走近展柜，按 E 看看里面。", en: "This is Aether. In the middle is Lumina’s map: Lumina isn’t lit yet. Walk up to a showcase and press E to look inside.",
    fr: "Voici Aether. Au milieu, la carte de Lumina : Lumina n’est pas encore allumée. Approchez-vous d’une vitrine et appuyez sur E pour regarder dedans.", zht: "這裡是 Aether。中間是 Lumina 的地圖：Lumina 還沒有被點亮。走近展櫃，按 E 看看裡面。",
    tactile: { zh: "这里是 Aether。中间是 Lumina 的地图：Lumina 还没有被点亮。走近展柜，点出现的按钮。", en: "This is Aether. In the middle is Lumina’s map: Lumina isn’t lit yet. Walk up to a showcase and tap the button that appears.",
      fr: "Voici Aether. Au milieu, la carte de Lumina : Lumina n’est pas encore allumée. Approchez-vous d’une vitrine et touchez le bouton qui apparaît.", zht: "這裡是 Aether。中間是 Lumina 的地圖：Lumina 還沒有被點亮。走近展櫃，點出現的按鈕。" },
  },
  jeux: { zh: "这里是 Game Development。Frame 正在构思与制作中：世界观和故事逐渐成形，工作坊也在推进。坐到电脑前，看看它的页面。",
    en: "This is Game Development. Frame is in development: its world and story are taking shape, and the workshop is progressing. Sit at the computer to see its page.",
    fr: "Voici Game Development. Frame est en conception : son monde et son récit prennent forme, et l’atelier avance. Asseyez-vous devant l’ordinateur pour voir sa page.", zht: "這裡是遊戲開發。Frame 正在構思與製作中：世界觀和故事逐漸成形，工作坊也在推進。坐到電腦前，看看它的頁面。" },
  mondes: { zh: "这里是 Mondes，Yosuljin 的其他项目。中间是这座博物馆的模型：那个小光点就是你。",
    en: "This is Mondes, Yosuljin’s other projects. In the middle is a model of this museum: that little light is you.",
    fr: "Voici Mondes, les autres projets de Yosuljin. Au milieu, une maquette de ce musée : le petit point lumineux, c’est vous.", zht: "這裡是世界，Yosuljin 的其他專案。中間是這座博物館的模型：那個小光點就是你。" },
  photographie: { zh: "这里是暗房。照片还没有来，墙上的相框在等它们。",
    en: "This is the darkroom. The photos haven’t come yet; the frames on the walls are waiting for them.",
    fr: "Voici la chambre noire. Les photos ne sont pas encore venues ; les cadres aux murs les attendent.", zht: "這裡是暗房。照片還沒有來，牆上的相框在等它們。" },
  ecriture: { zh: "这里是图书馆。书架上只有一本书：拿起它，放到阅读台上读。",
    en: "This is the library. There’s only one book on the shelves: take it, and lay it on the lectern to read.",
    fr: "Voici la bibliothèque. Il n’y a qu’un seul livre sur les étagères : prenez-le et posez-le sur le pupitre pour le lire.", zht: "這裡是圖書館。書架上只有一本書：拿起它，放到閱讀台上讀。" },
  livre: { zh: "把它放到阅读台上。", en: "Lay it on the lectern.", fr: "Posez-le sur le pupitre.", zht: "把它放到閱讀台上。" },
  range: { zh: "我把书放回书架上了。", en: "I put the book back on its shelf.", fr: "J’ai remis le livre sur son étagère.", zht: "我把書放回書架上了。" },
  suivre: { zh: "跟我来。", en: "Follow me.", fr: "Suivez-moi.", zht: "跟我來。" },
  arrive: { zh: "到了。", en: "Here we are.", fr: "Nous y voilà.", zht: "到了。" },
  retour: { zh: "欢迎回来。", en: "Welcome back.", fr: "Bon retour parmi nous.", zht: "歡迎回來。" },
};
