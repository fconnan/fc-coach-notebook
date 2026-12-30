import type { ActionSpeed } from './play';
import type { PlacedTitle } from './title';

export const SCHEMA_VERSION = 'fccn-schema:1';

export type SchemaUnit = 'meters' | 'relative' | 'fill';

/** Dessin déjà lu : le markup est le contenu du fichier, sans la balise svg. */
export interface StretchSpec {
  x?: string;
  y?: string;
}

/** Taille du viewBox. Les pixels l'emportent sur les mètres dès qu'un côté est écrit. */
export interface SizeSpec {
  /** Largeur réelle, en mètres. Ignorée si `displayW` est écrit. */
  realW?: number;
  /** Hauteur réelle, en mètres. Ignorée si `displayH` est écrit. */
  realH?: number;
  /** Largeur en pixels du display. Devient des mètres par `px / ppm`. */
  displayW?: number;
  /** Hauteur en pixels du display. Devient des mètres par `px / ppm`. */
  displayH?: number;
  /** Largeur de vignette, en mètres. La vignette ignore `displayW`. */
  previewW?: number;
  /** Hauteur de vignette, en mètres. La vignette ignore `displayH`. */
  previewH?: number;
}

export interface SvgAsset {
  /** Conditions `param=valeur` sous lesquelles ce dessin est choisi. Vide : toujours. */
  when: Record<string, string>;
  /** Valeurs simples de l’appel `svg`. Les arguments de l’appel posé les recouvrent. */
  params?: Record<string, string | number>;
  /** Attributs par id du dessin. Une valeur qui nomme un param déclaré le lit. */
  parts?: Record<string, Record<string, string>>;
  markup: string;
  viewBox: string;
  /** Bandes d’étirement, lues sur le YAML de l’élément. */
  stretch?: StretchSpec;
  /** Taille réelle, lue sur le YAML de l’élément. */
  size?: SizeSpec;
  /** Étirement à la pose. `ratio` garde les proportions, `free` déforme. Absent : pas de poignées. */
  fit?: 'ratio' | 'free';
  /** Le dessin se voit. Il ne se sélectionne pas et ne se déplace pas. */
  fixed?: boolean;
  /** id des parties du dessin qui gardent l'horizontale quand l'objet tourne. */
  upright?: string[];
}

/** Réglages de pose qui ne s’appliquent que lorsque ce paramètre vaut cette valeur. */
export interface WhenSetting {
  param: string;
  value: string;
  doc: Partial<SchemaDoc>;
}

export interface SchemaDoc {
  version?: string;
  /** Genre, posé à la lecture depuis le nom du fichier : object, pitch, shape, formation, zone. */
  type?: string;
  /** Identifiant pointé, posé à la lecture : equipement.ball. Il n’est pas enregistré. */
  id?: string;
  /** Sur un exercice, le titre. Sur un élément, le nom affiché. Écrit juste après `version`. */
  name?: string;
  /** Texte de la page. Une chaîne, ou `{ text, dx, dy }`. */
  title?: string | { text?: string; dx?: number; dy?: number };
  units?: SchemaUnit;
  width?: number;
  length?: number;
  margin?: number;
  /** Couleur autour du terrain. */
  around?: string;
  /** Point du terrain, en mètres, qui se pose sur l’origine du document. */
  origin?: { x?: number; y?: number };
  boundary?: string;
  /** Objets posés. Un appel s’écrit avec l’identifiant du fichier, par exemple `zone.rect`. */
  items?: ItemSpec[];
  /** Vitesses en m/s. Une clé absente laisse le réglage de l'application. */
  speed?: Partial<ActionSpeed>;
  /** Les flèches d'action déjà terminées restent affichées. */
  past?: boolean;
  /** `false` cache le numéro sur le jeton. Absent, il s'affiche. Le numéro reste l'adresse d'une passe. */
  numbers?: boolean;
  /** Largeur du display, en pixels. Sur un schéma ou un terrain, le rectangle. Sur un objet, sa taille à l'écran. */
  'display-w'?: number;
  /** Hauteur du display, en pixels. */
  'display-h'?: number;
  /** Largeur de vignette, en mètres. Sur un objet, sa taille. Sur une composition relative, le rectangle de pose. */
  'preview-w'?: number;
  /** Hauteur de vignette, en mètres. Sur un objet, sa taille. Sur une composition relative, le second côté de pose. */
  'preview-h'?: number;
  /** Départ d’un chemin de démonstration, en mètres. */
  'preview-p'?: { x: number; y: number };
  /** Arrivée d’un chemin de démonstration, en mètres. */
  'preview-to'?: { x: number; y: number };
  /** Facteur des objets sur la vignette. Absent ou 1 : taille `$preview` de l’objet. */
  'preview-scale'?: number;
  /** Paramètres déclarés et leur valeur. Une entrée, une clé. Une liste de nombres est admise. */
  parameters?: Array<Record<string, string | number | boolean | Array<string | number>>>;
  /** Valeurs conditionnelles `p=v`. Les groupes nommés des paramètres règlent les appels. */
  defaults?: Array<Record<string, Record<string, string | number | boolean | Array<string | number>>>>;
  /** Fond des objets posés sur ce document : `dark` ou `light`. */
  mode?: 'dark' | 'light';
  /** Longueur d’une flèche ou d’un objet extensible à l’insertion, en part du grand côté. */
  'insert-length'?: number | string;
  /** Copie les joueurs de la formation au lieu d’écrire un appel. */
  'insert-by-value'?: boolean;
  /** Largeur réelle du viewBox, en mètres. */
  'real-w'?: number;
  /** Hauteur réelle du viewBox, en mètres. */
  'real-h'?: number;
  /** Bandes horizontales : fixed, stretch ou repeat(pas). */
  'stretch-x'?: string;
  /** Bandes verticales. */
  'stretch-y'?: string;
  /** Étirement. `ratio` garde les proportions, `free` déforme, `none` retire les poignées. */
  fit?: string;
  /** Le dessin se voit. Il ne se sélectionne pas et ne se déplace pas. */
  fixed?: boolean;
  /** Un seul exemplaire sur le schéma. Un nouvel ajout remplace le précédent. */
  unique?: boolean;
  /** Cet élément fournit le rectangle du document. */
  frame?: boolean;
  /** Sans largeur ni hauteur, l’élément prend le rectangle du parent. */
  fill?: 'parent';
  /** `full` pose les enfants sur le rectangle entier. Absent : après la marge. */
  box?: 'full' | 'content';
  /** Le document reprend l’origine du terrain qu’il cite. */
  'inherit-origin'?: boolean;
  /** Terrain montré pour placer les joueurs. Il n’est pas un item et ne se dessine pas à l’insertion. */
  guide?: string;
  /** Inclinaison de la page, en degrés, de 0 à 60. */
  perspective?: number;
  /** Quart de tour de la page : 0 ou 270. */
  pivot?: number;
  /** Peint le rectangle. Une zone qui en contient d’autres ne se peint que posée sur un schéma. */
  wash?: boolean;
  /** Jeton, ballon tenu, ou flèche d’action. Une flèche de dessin n’a pas d’acteur. */
  actor?: 'player' | 'ball' | 'player_run' | 'player_move' | 'ball_move';
  /** Forme écrite quand on ajoute l’élément. */
  insert?: 'field' | 'group' | 'number' | 'path' | 'point';
  /** Ordre de dessin. Absent, il vaut 0. L’appel peut le recouvrir. */
  'z-index'?: number;
  /** Élément dont celui-ci reprend le dessin, les paramètres, les boutons et la couche. */
  base?: string;
  /** Absent de la palette et de l’insertion. Ne se transmet pas. */
  hidden?: boolean;
  /** Couche de dessin. 0 terrain, 1 zone, 2 le reste. L’ordre dans la couche reste `z-index`. */
  band?: number;
  /** Rang du bloc de cette famille à l’écriture. Il ne change pas l’ordre de dessin. */
  'block-order'?: number;
  /** Rang du bloc `$group`, lu sur `object`. */
  'block-group'?: number;
  /** Rang du bloc `$draw`, lu sur `object`. */
  'block-draw'?: number;
  /** Place des boutons. `right`, `right.groupe`, `bottom` ou `bottom.groupe`. */
  toolbar?: Record<string, string>;
  /** id des parties du dessin qui gardent l'horizontale quand l'objet tourne. */
  upright?: string[];
  viewBox?: string;
  /** Tracé d’une flèche. Une clé posée sur la flèche le recouvre. */
  trace?: TraceSpec;
  /** Ancien nom de `trace`. La lecture le recopie dans `trace`. */
  trajectory?: TraceSpec;
  /** Surcharge d’aperçu. Dans un fichier, ces valeurs sont les arguments de l’item `svg`. */
  params?: Record<string, string | number>;
  /** Rendu calculé à la lecture, pour l’icône. Il n’est pas enregistré. */
  preview?: string;
  /** Réglages de pose selon `param=valeur`. Ils ne sont pas réécrits dans le fichier. */
  whenSettings?: WhenSetting[];
}

/** Géométrie d’un tracé de flèche, en mètres. */
export interface TraceSpec {
  motif?: 'none' | 'sine' | 'zigzag';
  /** Points de passage du tracé de démonstration. */
  via?: MarkPoint[];
  wave?: number;
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  trim?: number;
  /** Pointe : aucune, au départ, à l’arrivée, ou aux deux bouts. */
  head?: 'none' | 'start' | 'end' | 'both';
  /** Colonne : segments, courbe lisse, ou bézier dont les passages portent `in` et `out`. */
  curve?: 'line' | 'smooth' | 'free';
  ink?: string;
  width?: number;
  /** Plein, pointillé, tirets, tiret-point, ou un tableau de longueurs. */
  dash?: string;
}

/** Ancien nom de `TraceSpec`. */
export type TrajectorySpec = TraceSpec;

export interface CallArgs {
  name?: string | number;
  /** Texte de l’objet. Une chaîne, ou `{ text, dx, dy }` pour le décaler à l’écran. */
  title?: string | { text?: string; dx?: number; dy?: number };
  team?: string;
  /** Demi-terrain du document. Le rectangle vient de la zone de ce nom. */
  pitch?: string;
  /** Chemin d’un dessin, relatif au fichier de l’élément. */
  path?: string;
  /** Couleur du lavis, à la place de {{fill}} dans le dessin. Sans alpha, un lavis coloré est à 0,2. */
  fill?: string;
  /** Sélection bloquée. Absent : un terrain l’est, le reste non. */
  locked?: boolean;
  /** Nom du style de dessin. Absent : le style sans nom, sinon le premier. */
  style?: string;
  /** Ordre de dessin de cette pose. Absent, le réglage de l’élément, puis 0. */
  'z-index'?: number;
  /** Transparence du lavis, de 0 à 1. */
  alpha?: number;
  /** Position. Un nombre absent vaut 0. Un texte nomme un point du terrain. */
  p?: MarkPoint | string;
  /** Taille. Un nombre absent vaut 0. */
  s?: MarkSize | string;
  /** Rectangle. Un nombre absent vaut 0. Un texte nomme un rectangle du terrain. */
  r?: MarkRect | string;
  /** Cercle. Un nombre absent vaut 0. Un texte nomme un cercle du terrain. */
  c?: MarkCircle | string;
  unit?: SchemaUnit;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  angle?: number;
  'real-w'?: number;
  'real-h'?: number;
  /** Largeur de cette pose, en pixels du display. */
  'display-w'?: number;
  /** Hauteur de cette pose, en pixels du display. */
  'display-h'?: number;
  /** Position liée à l’hôte. Un nom cite un champ (`p`, `to`). Un point est en unités de l’hôte. */
  $at?: string | { x?: number; y?: number };
  /** Départ d’un trait, nom d’un champ de l’hôte. */
  $from?: string;
  /** Arrivée d’un trait, nom d’un champ de l’hôte. */
  $to?: string;
  'stretch-x'?: string;
  'stretch-y'?: string;
  upright?: string[];
  fixed?: boolean;
  /** Étirement de cette pose. `ratio` garde les proportions, `free` déforme, `none` retire les poignées. */
  fit?: string;
  player?: string | number;
  width?: number;
  length?: number;
  margin?: BoxInset;
  padding?: BoxInset;
  boundary?: string;
  /** Demi-tour autour du centre. 180 échange les extrémités et les côtés. */
  rotate?: number;
  /** Arrivée d'une flèche posée. */
  to?: MarkPoint | number[];
  /** Points de passage d'une flèche, dans l'ordre. Sans point, le trait est droit. */
  via?: (MarkPoint | number[])[];
  /** Préréglage de flèche, ou none pour un déplacement sans dessin. */
  arrow?: string;
  wave?: number;
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  dash?: string;
  ink?: string;
  /** Identifiant stable, écrit à la première liaison. */
  id?: string;
  /** Pointe de la flèche. */
  head?: 'none' | 'start' | 'end' | 'both';
  /** Segmentation de la flèche. */
  curve?: 'line' | 'smooth' | 'free';
  /** Motif posé sur la colonne. */
  motif?: 'none' | 'sine' | 'zigzag';
  /** Le joueur part avec le ballon. */
  ball?: boolean;
  /** Gestes, dans l'ordre. */
  actions?: ActionSpec[];
  /** Objets posés dans cet appel. */
  items?: ItemSpec[];
  shape?: ItemSpec[];
  formation?: ItemSpec[];
  zone?: ItemSpec[];
}

/** Une seule clé : le type, ou une enveloppe `zone`, `formation`, `shape`. */
export interface ItemSpec {
  [key: string]: string | number | boolean | CallArgs | ItemSpec | ItemSpec[];
}

export interface BoxEdges {
  x?: number;
  y?: number;
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export type BoxInset = number | BoxEdges;

export interface Rect {
  x: number;
  y: number;
  w?: number;
  h?: number;
  width?: number;
  height?: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MarkPoint {
  x?: number;
  y?: number;
  /** Objet lié : `team:name` pour un joueur, sinon son `id`. */
  link?: string;
  /** Point d’aimant (`nw` … `se`, `c`) ou sommet de chemin (`k0`, `k1`…). Absent : le centre. */
  at?: string;
  /** Texte posé sur ce point. Une chaîne, ou `{ text, dx, dy }`. */
  title?: string | { text?: string; dx?: number; dy?: number };
}

export interface MarkSize {
  w?: number;
  h?: number;
}

export interface MarkRect {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

export interface MarkCircle {
  x?: number;
  y?: number;
  radius?: number;
}

/** Partie nommée de `define`. L’appel choisit les champs qu’il lit. */
export interface MarkPart {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  radius?: number;
}

export interface Spot {
  x: number;
  y: number;
}

/** Trajet d'une flèche. Sans `via`, le trait est la droite du joueur au point d'arrivée. */
export interface Travel extends Spot {
  /** Préréglage, par exemple zigzag. `none` dessine rien : le joueur suit quand même le tracé. */
  arrow?: string;
  /** Points de passage, dans le repère du terrain. */
  via?: MarkPoint[];
  /** Longueur d'onde, en mètres. */
  wave?: number;
  /** Amplitude latérale, en mètres. */
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  width?: number;
  dash?: string;
  ink?: string;
}

/** Joueur désigné par son équipe et son numéro. Les deux clés sont obligatoires. */
export interface PlayerRef {
  team: string;
  name: string | number;
  /** `start` : à son placement. Un id : à la fin de cette action. Absent : au prochain besoin de balle. */
  at?: string;
}

/** Corps d'une action. `to` est un point, ou un joueur pour une passe. */
export interface ActionBody {
  /** Texte de l'action. Une chaîne, ou `{ text, dx, dy }`. */
  title?: string | { text?: string; dx?: number; dy?: number };
  /** Point de départ, quand le geste ne part pas du joueur. */
  p?: MarkPoint;
  to?: MarkPoint | PlayerRef | number[];
  via?: MarkPoint[];
  id?: string;
  /** Secondes ajoutées au départ. */
  wait?: number;
  /** Départ en même temps que l'action de cet id. */
  with?: string;
  /** Départ à la fin de l'action de cet id. */
  after?: string;
  /** Durée imposée, en secondes. Elle l'emporte sur la vitesse. Absente : distance divisée par la vitesse. */
  duration?: number;
  /** Vitesse imposée, en m/s. Ignorée si `duration` est écrit. */
  speed?: number;
  /** Point de rencontre. `hold` retarde le départ. `float` garde le départ jusqu'à l'autre. */
  meet?: 'hold' | 'float';
  arrow?: string;
  wave?: number;
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  width?: number;
  dash?: string;
  ink?: string;
  head?: 'none' | 'start' | 'end' | 'both';
  curve?: 'line' | 'smooth' | 'free';
  motif?: 'none' | 'sine' | 'zigzag';
}

/** Une seule clé : le geste. */
export interface ActionSpec {
  run?: ActionBody;
  dribble?: ActionBody;
  pass?: ActionBody;
  shoot?: ActionBody;
}

export interface LibraryEntry {
  id: string;
  /** Famille : pitch, zone, setup, equipement, formation, player, arrow, sample. */
  type: string;
  /** Reste de l’identifiant : ball, rect-20x15. */
  name: string;
  file: string;
  dir: string;
  doc: SchemaDoc;
  svgs: SvgAsset[];
}

export interface PlacedPlayer {
  id: string;
  team: string;
  /** Numéro affiché. Vide : le joueur n’en a pas. Ce n’est pas son identité. */
  name?: string;
  x: number;
  y: number;
  /** Degrés, autour du point de pose. 0 pointe vers le haut du terrain. */
  angle?: number;
  /** Élément de bibliothèque qui a dessiné ce joueur. */
  element?: string;
  /** Paramètres résolus, pour le menu et le dessin. */
  params?: Record<string, string>;
  /** Dessin du jeton, avec le numéro déjà inscrit. */
  svg: string;
  /** Chemin YAML dans le schéma, par exemple `items/2/player`. */
  ref?: string;
  /** Vient d’une forme : sélectionnable, mais ses coordonnées ne sont pas dans ce fichier. */
  locked?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  relative?: boolean;
  /** Mètres par unité de dessin, pour ramener le SVG à sa taille réelle. */
  ux?: number;
  uy?: number;
  /** Rayon réel du jeton, en mètres. */
  radius?: number;
  /** Grand côté réel, en mètres. */
  real?: number;
  /** Largeur réelle, en mètres. */
  realW?: number;
  /** Hauteur réelle, en mètres. */
  realH?: number;
  /** La taille vient de pixels du display. Un redimensionnement réécrit `$display`. */
  pixels?: boolean;
  /** Poignées de la sélection. Absent : aucune. */
  fit?: 'ratio' | 'free';
  /** id des parties du dessin qui gardent l'horizontale. */
  upright?: string[];
  /** Visible, sans sélection ni déplacement. */
  fixed?: boolean;
  /** Ordre de dessin. Absent, il vaut 0. */
  z?: number;
  /** Clic gauche et rectangle ignorés. Le clic droit l’atteint. */
  guard?: boolean;
  /** Part avec un ballon. */
  ball?: boolean;
  /** A le ballon à la fin de sa séquence. */
  owns?: boolean;
}

export interface PlacedMark {
  svg: string;
  x: number;
  y: number;
  /** Élément de bibliothèque qui a dessiné ce repère. */
  element?: string;
  /** Paramètres résolus. */
  params?: Record<string, string>;
  /** Degrés, autour du point d’ancrage, sens antihoraire sur le schéma. */
  angle?: number;
  /** Le dessin contient déjà cette orientation. Le groupe reste droit. */
  posed?: boolean;
  /** Orientation écrite, quand le dessin est déjà tourné. */
  heading?: number;
  /** Vues déjà tournées, une par angle. La vue affichée est `pose`. */
  poses?: { angle: number; markup: string }[];
  /** Angle de la vue affichée, parmi `poses`. */
  pose?: number;
  ref?: string;
  locked?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  relative?: boolean;
  /** Taille posée, en mètres. */
  w?: number;
  h?: number;
  /** ViewBox source, présent quand le dessin a des règles d’étirement. */
  box?: { x: number; y: number; w: number; h: number };
  stretch?: StretchSpec;
  ux?: number;
  uy?: number;
  /** viewBox du fichier, ou du dessin étiré. Les coordonnées du SVG y sont exprimées. */
  viewBox?: string;
  /** Identifiant pour une liaison. */
  link?: string;
  /** Grand côté réel, en mètres. */
  real?: number;
  /** La taille vient de pixels du display. Un redimensionnement réécrit `$display`. */
  pixels?: boolean;
  /** Poignées de la sélection. Absent : aucune. */
  fit?: 'ratio' | 'free';
  /** id des parties du dessin qui gardent l'horizontale. */
  upright?: string[];
  /** Visible, sans sélection ni déplacement. */
  fixed?: boolean;
  /** Ordre de dessin. Absent, il vaut 0. */
  z?: number;
  /** Clic gauche et rectangle ignorés. Le clic droit l’atteint. */
  guard?: boolean;
}

export interface PlacedZone {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  alpha?: number;
  ref?: string;
  /** Ordre de dessin. Absent, il vaut 0. */
  z?: number;
  /** Clic gauche et rectangle ignorés. Le clic droit l’atteint. */
  guard?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  /** x, y, w, h sont des fractions du rectangle parent. */
  relative?: boolean;
  /** Identifiant pour une liaison. */
  link?: string;
  /** Élément posé, pour lire ses paramètres. */
  element?: string;
  /** Paramètres résolus de cette pose. */
  params?: Record<string, string>;
}

export interface ArrowMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'dribble' | 'run' | 'pass' | 'shoot';
  /** Dessin étiré le long de +x, depuis l’origine. */
  svg?: string;
  /** Orientation dans le repère du schéma, en degrés. */
  angle?: number;
  /** Préréglage arrow.*, s'il diffère du type de mouvement. `none` ne dessine pas le trait. */
  arrow?: string;
  /** Motif résolu : sine et zigzag portent une onde. */
  motif?: 'none' | 'sine' | 'zigzag';
  /** Points de passage, dans le repère de la scène. */
  via?: MarkPoint[];
  /** Chemin YAML, par exemple `items/2/player/actions/0/dribble`. */
  ref?: string;
  /** `player` : le départ est le joueur. `free` : la flèche est posée dans le schéma. */
  start?: 'player' | 'free';
  /** Ligne médiane, sans motif, en coordonnées de scène. */
  line?: string;
  /** L'arrivée est un joueur : pas de poignée sur la pointe. */
  tip?: boolean;
  locked?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  relative?: boolean;
  wave?: number;
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  width?: number;
  dash?: string;
  ink?: string;
  head?: 'none' | 'start' | 'end' | 'both';
  curve?: 'line' | 'smooth' | 'free';
  /** Liaison du départ, et le point d’aimant. */
  fromLink?: string;
  fromAt?: string;
  /** Liaison de l’arrivée. */
  toLink?: string;
  toAt?: string;
  /** L'arrivée est liée, sans que le trait suive le centre (le raccourci au contour reste). */
  boundEnd?: boolean;
  /** Id posé sur la flèche, pour qu'une autre extrémité puisse s'y lier. */
  anchorId?: string;
  /** Joueur qui suit cette ligne médiane. */
  actor?: string;
  /** Longueur de la ligne médiane, en mètres. */
  length?: number;
  /** Point de la ligne médiane. 1 est la cible. */
  pointAt?: (fraction: number) => { x: number; y: number };
  /** Le dessin est déjà en coordonnées de scène. */
  world?: boolean;
  /** Ordre de dessin. Absent, il vaut 0. */
  z?: number;
  /** Clic gauche et rectangle ignorés. Le clic droit l’atteint. */
  guard?: boolean;
  /** L'action enfreint une règle. Le trait est dessiné quand même. */
  invalid?: string;
}

export interface PaintLayer {
  z: number;
  /** 0 terrain, 1 zone, 2 le reste. La couche l'emporte sur `z`. */
  band: number;
  ref: string;
  seq: number;
  space: 'screen' | 'world';
  markup: string;
}

export interface Scene {
  /** Orientation à l’affichage ; les objets restent dans le repère du terrain. */
  turn?: 90;
  width: number;
  length: number;
  margin: number;
  /** Décalage du terrain : ce point du dessin est à l’origine du document. */
  pitchX?: number;
  pitchY?: number;
  /** Pitch drawing in SVG coordinates, y downward, origin at the top-left of the playing area. */
  drawing: string;
  /** Tracés SVG simples, en mètres, dans le repère du schéma (Y vers le haut). */
  ink: string;
  inkBounds: { minX: number; minY: number; maxX: number; maxY: number }[];
  zones: PlacedZone[];
  players: PlacedPlayer[];
  marks: PlacedMark[];
  arrows: ArrowMark[];
  balls: PlacedBall[];
  /** Fragments déjà placés, chacun avec son z et son repère. Absent : l’ordre historique. */
  layers?: PaintLayer[];
  /** Bibliothèque du dessin, pour la couche des joueurs, zones et ballons. */
  library?: Map<string, LibraryEntry>;
  /** Durée de la timeline, en secondes. */
  duration: number;
  /** Couleur du fond quand le schéma contient un terrain. */
  ground?: string;
  /** Cadre de vignette : le viewBox ne s’élargit pas autour des objets. */
  tight?: boolean;
  /** Rectangle de composition sans terrain : fond uni, sans couleur autour ni contour. */
  plate?: { fill: string; ink?: string };
  /** Display résolu : rectangle en pixels, et pixels par mètre du terrain. */
  display?: { width: number; height: number; ppm: number };
  /** Textes peints hors du dessin, pour qu’ils ne tournent pas avec la vue. */
  titles?: PlacedTitle[];
  error?: string;
  /** Objets masqués, encore dessinés en édition. */
  hiddenRefs?: Set<string>;
}

export interface PlacedBall {
  x: number;
  y: number;
  svg: string;
  /** viewBox du fichier. Les coordonnées du SVG y sont exprimées. */
  viewBox?: string;
  ref?: string;
  radius?: number;
  radiusY?: number;
  real?: number;
  /** La taille vient de pixels du display. */
  pixels?: boolean;
  fit?: 'ratio' | 'free';
  fixed?: boolean;
  locked?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  relative?: boolean;
  /** Ordre de dessin. Absent, il vaut 0. */
  z?: number;
  /** Clic gauche et rectangle ignorés. Le clic droit l’atteint. */
  guard?: boolean;
}