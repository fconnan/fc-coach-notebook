import type { JSONSchema } from 'monaco-yaml';
import source from './fccn-schema-1.json' with { type: 'json' };
import { behaviorOf } from './behavior';
import { FAMILIES } from './blocks';
import { declaredParams, paramChoices } from './parameters';
import { svgGeom, svgPaint, svgTags } from './svgShape';
import type { LibraryEntry, SchemaDoc } from './types';

const TEST_BODY: JSONSchema = {
  type: 'array',
  description: 'Corps du test. Ces items sont posés quand le paramètre a cette valeur.',
  items: { $ref: '#/definitions/item' }
};

type KnownEntry = Pick<LibraryEntry, 'id' | 'type'> & { doc?: SchemaDoc };

function asLibrary(entries: KnownEntry[]): LibraryEntry[] {
  return entries.filter(item => item.doc).map(item => ({
    id: item.id,
    type: item.type,
    name: item.id.includes('.') ? item.id.slice(item.id.indexOf('.') + 1) : item.id,
    file: '',
    dir: '',
    doc: item.doc as SchemaDoc,
    svgs: []
  }));
}

function familyNames(family: string, library: LibraryEntry[]): string[] {
  return library
    .filter(entry => entry.id.startsWith(`${family}.`))
    .map(entry => entry.id.slice(family.length + 1))
    .sort((a, b) => a.localeCompare(b, 'fr'));
}

function namedEntrySchema(family: string, library: LibraryEntry[]): JSONSchema {
  const properties: Record<string, JSONSchema> = {};
  for (const name of familyNames(family, library)) properties[name] = callSchema(`${family}.${name}`, library);
  return {
    type: 'object',
    minProperties: 1,
    maxProperties: 1,
    additionalProperties: false,
    properties
  };
}

function familyList(family: string, library: LibraryEntry[]): JSONSchema {
  const names = familyNames(family, library);
  const options: JSONSchema[] = [];
  if (names.length) options.push({ type: 'string', enum: names, description: 'Appel sans paramètre.' });
  if (names.length) options.push(namedEntrySchema(family, library));
  options.push({
    type: 'object',
    minProperties: 1,
    maxProperties: 1,
    additionalProperties: false,
    description: 'Appel dont le nom vient du paramètre mark.',
    properties: { $mark: callSchema(`${family}.plot`, library) }
  });
  if (family === 'player' || library.some(entry => entry.id === family)) options.push(callSchema(family, library));
  return {
    type: 'array',
    description: `Bloc ${family}.`,
    items: options.length === 1 ? options[0] : { oneOf: options }
  };
}

function drawEntrySchema(): JSONSchema {
  const properties: Record<string, JSONSchema> = {};
  for (const tag of svgTags()) properties[tag] = svgSchema(tag);
  properties.svg = svgFileSchema();
  return {
    type: 'object',
    minProperties: 1,
    maxProperties: 1,
    additionalProperties: false,
    description: 'Dessin brut ou inclusion svg.',
    properties
  };
}

function groupEntrySchema(): JSONSchema {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'Groupe. x et y décalent le contenu. Les objets sont dans items, en blocs de famille.',
    properties: {
      x: { type: 'number', description: 'Décalage, dans l’unité de la liste parente.' },
      y: { type: 'number', description: 'Décalage, dans l’unité de la liste parente.' },
      unit: { enum: ['meters', 'relative', 'fill'], description: 'Unité des enfants. fill : fractions du rectangle, 1 vaut 100 %.' },
      w: { type: 'number', description: 'Largeur. Avec h, le groupe se pose comme l’élément copié.' },
      h: { type: 'number', description: 'Hauteur. Avec w, le groupe se pose comme l’élément copié.' },
      locked: { type: 'boolean', description: 'Sélection bloquée. Absent : le groupe ne l’est pas.' },
      title: { description: 'Texte du groupe, au centre. Une chaîne, ou { text, dx, dy }.', oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: false, properties: { text: { type: 'string' }, dx: { type: 'number' }, dy: { type: 'number' } } }] },
      'z-index': { type: 'number', description: 'Ordre de dessin. Absent, il vaut 0.' },
      params: { type: 'array', description: 'Paramètres de l’élément copié.', items: { type: 'object', additionalProperties: true } },
      items: { type: 'array', description: 'Blocs de famille, $group et $draw.', items: { $ref: '#/definitions/item' } }
    }
  };
}

export function schemaDocument(entries: KnownEntry[]): JSONSchema {
  const library = asLibrary(entries);
  const doc = structuredClone(source) as JSONSchema;
  const definitions = doc.definitions;
  const lists: Record<string, JSONSchema> = {};
  for (const family of FAMILIES) lists[family] = familyList(family, library);
  if (definitions) {
    definitions.groupEntry = groupEntrySchema();
    definitions.item = {
      description: 'Un bloc de famille, $group, $draw ou $repeat. Une famille n’apparaît qu’une fois.',
      type: 'object',
      minProperties: 1,
      maxProperties: 1,
      additionalProperties: false,
      properties: {
        ...lists,
        $group: { type: 'array', items: { $ref: '#/definitions/groupEntry' } },
        $draw: { type: 'array', items: drawEntrySchema() },
        $repeat: repeatSchema()
      },
      patternProperties: { '^[\\w-]+=[\\w.-]+$': TEST_BODY }
    };
  }
  return doc;
}

function repeatSchema(): JSONSchema {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['columns', 'rows', 'items'],
    description: 'Répète items sur une grille. La case 1 est en bas à gauche. Chaque copie reçoit x, y, w, h, number et on.',
    properties: {
      columns: { description: 'Nombre de colonnes, ou nom d’un paramètre.', oneOf: [{ type: 'integer', minimum: 1 }, { type: 'string' }] },
      rows: { description: 'Nombre de lignes, ou nom d’un paramètre.', oneOf: [{ type: 'integer', minimum: 1 }, { type: 'string' }] },
      select: { type: 'string', description: 'Paramètre liste. Une case dont le numéro y figure reçoit on: true.' },
      items: { type: 'array', description: 'Blocs répétés dans chaque case.', items: { $ref: '#/definitions/item' } }
    }
  };
}

function svgFileSchema(): JSONSchema {
  return {
    type: 'object',
    description: 'Dessin SVG. path est le fichier. Un groupe porte l’id d’un élément du dessin : chaque champ est un attribut. Une valeur égale à un paramètre déclaré le lit.',
    properties: {
      path: { type: 'string', description: 'Chemin relatif au fichier YAML.' }
    },
    additionalProperties: {
      description: 'Attribut, ou groupe d’attributs d’un id du dessin.',
      oneOf: [
        { type: ['string', 'number'] },
        { type: 'object', additionalProperties: { type: ['string', 'number'] } }
      ]
    }
  };
}

function svgSchema(tag: string): JSONSchema {
  const properties: Record<string, JSONSchema> = {};
  const centered = tag === 'circle' || tag === 'ellipse' || tag === 'rect';
  for (const name of svgGeom(tag)) {
    const key = (tag === 'circle' || tag === 'ellipse') && name === 'cx' ? 'x'
      : (tag === 'circle' || tag === 'ellipse') && name === 'cy' ? 'y'
        : name;
    properties[key] = key === 'd'
      ? { type: 'string', description: 'Tracé SVG, en mètres.' }
      : key === 'points'
        ? { description: 'Points, en mètres. Texte SVG ou liste de paires.', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 } }] }
        : {
            type: 'number',
            description: centered && (key === 'x' || key === 'y')
              ? 'Centre, en mètres. Absent, il vaut 0.'
              : 'En mètres.'
          };
  }
  for (const name of svgPaint()) properties[name] = { type: ['string', 'number'], description: 'Attribut de dessin SVG.' };
  if (tag === 'line' || tag === 'path' || tag === 'polyline') {
    properties.$from = { type: 'string', description: 'Départ : nom d’un champ de l’hôte, par exemple p.' };
    properties.$to = { type: 'string', description: 'Arrivée : nom d’un champ de l’hôte, par exemple to.' };
  }
  properties.title = {
    description: 'Texte du tracé. Une chaîne, ou { text, dx, dy }.',
    oneOf: [
      { type: 'string' },
      { type: 'object', additionalProperties: false, properties: {
        text: { type: 'string' },
        dx: { type: 'number' },
        dy: { type: 'number' }
      } }
    ]
  };
  if (tag === 'text') {
    properties.value = { type: 'string', description: 'Contenu. Ce n’est pas un attribut SVG.' };
    if (properties['font-size']) properties['font-size'] = { type: 'number', description: 'Taille, dans l’unité de la position. Absente, elle vaut 0,5.' };
    if (properties.x) properties.x = { type: 'number', description: 'Ancrage, au centre de la ligne. Absent, il vaut 0.' };
    if (properties.y) properties.y = { type: 'number', description: 'Ancrage, au centre de la ligne. Absent, il vaut 0.' };
  }
  if (tag === 'path') properties.curve = { type: 'string', enum: ['smooth', 'line', 'free'], description: 'Courbe lisse, segments droits, ou bézier libre.' };
  if (tag !== 'circle') properties.fit = { type: 'string', enum: ['none', 'ratio', 'free'], description: 'none : pas de poignées. ratio : étirable en gardant les proportions. free : déformable.' };
  return {
    type: 'object',
    additionalProperties: false,
    description: `Tracé SVG ${tag}. Pas de defs ni de marker.`,
    properties
  };
}

function paramSchema(param: { key: string; value: string }, names: string[]): JSONSchema {
  if (names.length) return { type: 'string', enum: names, description: `Paramètre ${param.key}.` };
  if (param.key === 'lines') return { type: 'integer', description: 'Nombre entier de bandes du terrain entier. Un demi-terrain en reprend la moitié. 0 ou 1 : un seul aplat.' };
  if (param.key === 'foot8') return { type: 'boolean', description: 'Affiche le terrain de foot à 8 sur la largeur, avec ses deux buts.' };
  if (param.key === 'trace') return { type: 'string', description: 'Couleur du traçage de foot à 8.' };
  if (param.key === 'stripe') return { type: 'string', description: 'Couleur du fond, et des bandes impaires quand les bandes sont actives.' };
  if (param.key === 'shade') return { type: 'string', description: 'Couleur des bandes paires.' };
  if (param.value === 'true' || param.value === 'false') return { type: 'boolean', description: `Paramètre ${param.key}.` };
  if (param.value.trim().startsWith('[')) return { type: 'array', items: { type: 'number' }, description: `Paramètre ${param.key}. Liste de numéros.` };
  if (/^-?\d+(?:\.\d+)?$/.test(param.value)) return { type: 'number', description: `Paramètre ${param.key}.` };
  return { type: 'string', description: `Paramètre ${param.key}.` };
}

function callSchema(id: string, library: LibraryEntry[]): JSONSchema {
  const self = library.find(item => item.id === id);
  const behavior = self ? behaviorOf(self.doc, new Map(library.map(entry => [entry.id, entry]))) : undefined;
  const actor = behavior?.actor;
  const nameSchema: JSONSchema = actor === 'player'
    ? { type: ['string', 'number'], description: 'Numéro.' }
    : { type: ['string', 'number'], description: 'Nom.' };
  const choices = self ? paramChoices(self, library) : [];
  const declared: Record<string, JSONSchema> = {};
  for (const param of self ? declaredParams(self, library) : []) {
    const names = choices.find(choice => choice.key === param.key)?.names || [];
    declared[param.key] = paramSchema(param, names);
  }
  return {
    description: `Élément ${id}.`,
    oneOf: [
      { type: 'object',
        properties: {
          name: nameSchema,
          title: {
            description: 'Texte de l’objet. Une chaîne, ou { text, dx, dy }. Le joueur le porte au-dessus du numéro, la zone en haut à l’intérieur, les autres au centre.',
            oneOf: [
              { type: 'string' },
              { type: 'object', additionalProperties: false, properties: {
                text: { type: 'string' },
                dx: { type: 'number', description: 'Décalage vers la droite de l’écran, en mètres.' },
                dy: { type: 'number', description: 'Décalage vers le haut de l’écran, en mètres.' }
              } }
            ]
          },
          pitch: { type: 'string', description: 'Demi-terrain du document. Le rectangle vient de la zone de ce nom.' },
          ...declared,
          p: { description: 'Position. Un nombre absent vaut 0. Un texte nomme un point du terrain.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markPoint' }] },
          s: { description: 'Taille. Un nombre absent vaut 0.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markSize' }] },
          r: { description: 'Rectangle. Un nombre absent vaut 0. Un texte nomme un rectangle du terrain.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markRect' }] },
          c: { description: 'Cercle. Un nombre absent vaut 0. Un texte nomme un cercle du terrain.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markCircle' }] },
          x: { type: 'number', description: 'Abscisse. Absente, elle vaut 0.' },
          y: { type: 'number', description: 'Ordonnée. Absente, elle vaut 0.' },
          w: { type: 'number', description: 'Largeur.' },
          h: { type: 'number', description: 'Hauteur.' },
          unit: { enum: ['meters', 'relative'], description: 'Unité.' },
          margin: { description: 'Marge extérieure au trait.', allOf: [{ $ref: '#/definitions/inset' }] },
          padding: { description: 'Marge intérieure au trait.', allOf: [{ $ref: '#/definitions/inset' }] },
          angle: { type: 'number', description: 'Angle, en degrés.' },
          style: { type: 'string', description: 'Choisit le test style= de ce nom sur l’élément.' },
          'real-w': { type: 'number', description: 'Largeur réelle de cette pose, en mètres.' },
          'real-h': { type: 'number', description: 'Hauteur réelle de cette pose, en mètres.' },
          'display-w': { type: 'number', description: 'Largeur de cette pose, en pixels du display.' },
          'display-h': { type: 'number', description: 'Hauteur de cette pose, en pixels du display.' },
          $at: { description: 'Place l’objet sur un champ de l’hôte, ou à une coordonnée de l’hôte.', oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: false, properties: { x: { type: 'number' }, y: { type: 'number' } } }] },
          'stretch-x': { type: 'string', description: 'Bandes horizontales de cette pose.' },
          'stretch-y': { type: 'string', description: 'Bandes verticales de cette pose.' },
          upright: { type: 'array', items: { type: 'string' }, description: 'Parties qui gardent l’horizontale.' },
          fixed: { type: 'boolean', description: 'Visible, sans sélection.' },
          fit: { type: 'string', enum: ['none', 'ratio', 'free'], description: 'Étirement. none : pas de poignées. ratio : proportions gardées. free : déformable.' },
          player: { type: ['string', 'number'], description: 'Joueur qui porte le ballon.' },
          id: { type: 'string', description: 'Identifiant pour une liaison. Écrit à la première liaison.' },
          ...(behavior?.insert === 'path' && !behavior?.trace ? {
            to: { description: 'Arrivée. Un point, ou une liaison { link, at }.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markPoint' }] }
          } : {}),
          ...(behavior?.trace ? {
            p: { description: 'Départ. Un point, ou une liaison { link, at }.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markPoint' }] },
            to: { description: 'Arrivée. Un point, ou une liaison { link, at }.', oneOf: [{ type: 'string' }, { $ref: '#/definitions/markPoint' }] },
            via: { type: 'array', description: 'Points de passage, dans l’ordre. Sans point, le trait est droit. Un bézier porte in et out.', items: { $ref: '#/definitions/markPoint' } },
            head: { type: 'string', enum: ['none', 'start', 'end', 'both'], description: 'Pointe : aucune, départ, arrivée, ou les deux.' },
            curve: { type: 'string', enum: ['line', 'smooth', 'free'], description: 'Segments, courbe lisse, ou bézier.' },
            motif: { type: 'string', enum: ['none', 'sine', 'zigzag'], description: 'Forme posée sur la colonne.' },
            ink: { type: 'string', description: 'Couleur du trait.' },
            dash: { type: 'string', description: 'plein, pointillé, tirets, tiret-point, ou un tableau de longueurs.' }
          } : {}),
          width: { type: 'number', description: 'Largeur.' },
          length: { type: 'number', description: 'Longueur.' },
          mirror: { type: 'boolean', description: 'Miroir : les deux extrémités s’échangent.' },
          rotate: { type: 'number', enum: [180], description: 'Demi-tour autour du centre.' },
          fill: { type: 'string', description: 'Couleur du lavis.' },
          alpha: { type: 'number', description: 'Transparence du lavis, de 0 à 1.' }
        }
      }
    ]
  };
}

export function namesFrom(entries: LibraryEntry[]): string[] {
  return [...new Set(entries.map(entry => entry.name).filter(Boolean))].sort();
}
