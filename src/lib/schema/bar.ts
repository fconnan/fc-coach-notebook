import type { ToolbarSlot } from './family';

export interface BarContext {
  ref: string;
  locked: boolean;
  action: boolean;
  actionKind: '' | 'run' | 'dribble' | 'pass' | 'shoot';
  aimsPlayer: boolean;
  meet: boolean | null;
  bound: boolean;
  player: { owns: boolean; ball: boolean } | null;
  canAdd: boolean;
  canRemove: boolean;
  canGroup: boolean;
  canUngroup: boolean;
}

export interface BarButton {
  id: string;
  group: string;
  place: 'right' | 'bottom' | 'left';
  label: string;
  /** Champ de l'inspecteur, ou une vue `$…`. Absent : une commande. */
  field?: string;
}

const GESTURES = ['run', 'dribble', 'pass', 'shoot'] as const;
const GESTURE_NAME = { run: 'Course', dribble: 'Conduite', pass: 'Passe', shoot: 'Tir' } as const;
const CHAIN_NAME = {
  run: 'Enchaîner une course',
  dribble: 'Enchaîner une conduite',
  pass: 'Enchaîner une passe',
  shoot: 'Enchaîner un tir'
} as const;

/** Les commandes connues. Le reste est un champ ou une vue. */
const COMMANDS = new Set([
  'clone', 'delete', 'group', 'ungroup', 'lock', 'ball',
  'run', 'dribble', 'pass', 'shoot', 'points', 'rekind', 'chain', 'meet', 'unbind'
]);

function button(slot: ToolbarSlot, id: string, label: string): BarButton {
  return { id, group: slot.group, place: slot.place, label };
}

/** Un bouton déclaré devient zéro, un ou plusieurs boutons, selon ce que la sélection permet. */
export function expandSlot(slot: ToolbarSlot, ctx: BarContext): BarButton[] {
  if (!ctx.ref && slot.id !== 'group') return [];
  if (slot.id.startsWith('$') || !COMMANDS.has(slot.id)) {
    return [{ ...button(slot, slot.id, slot.id), field: slot.id }];
  }
  switch (slot.id) {
    case 'lock':
      return ctx.ref && !ctx.isPitch
        ? [button(slot, ctx.locked ? 'unlock' : 'lock', ctx.locked ? 'Débloquer la sélection' : 'Bloquer la sélection')]
        : [];
    case 'delete':
      return ctx.ref ? [button(slot, 'delete', 'Supprimer')] : [];
    case 'clone':
      return ctx.ref && !ctx.action ? [button(slot, 'clone', 'Clone')] : [];
    case 'group':
      return ctx.canGroup ? [button(slot, 'group', 'Grouper')] : [];
    case 'ungroup':
      return ctx.canUngroup ? [button(slot, 'ungroup', 'Dégrouper')] : [];
    case 'ball':
      return ctx.player
        ? [button(slot, ctx.player.ball ? 'ball-off' : 'ball', ctx.player.ball ? 'Retirer le ballon' : 'Donner le ballon')]
        : [];
    case 'run':
    case 'dribble':
    case 'pass':
    case 'shoot': {
      if (!ctx.player) return [];
      const kind = slot.id;
      if (kind === 'run' ? ctx.player.owns : !ctx.player.owns) return [];
      return [button(slot, kind, GESTURE_NAME[kind])];
    }
    case 'points': {
      const out: BarButton[] = [];
      if (ctx.canAdd) out.push(button(slot, 'add', 'Ajouter un point'));
      if (ctx.canRemove) out.push(button(slot, 'remove', 'Enlever un point'));
      return out;
    }
    case 'unbind':
      return ctx.action && ctx.bound ? [button(slot, 'unbind', 'Enlever la liaison')] : [];
    case 'meet':
      return ctx.meet == null
        ? []
        : [button(slot, ctx.meet ? 'meet-off' : 'meet', ctx.meet ? 'La passe attend la course' : 'Arriver avec le ballon')];
    case 'rekind':
      return ctx.action
        ? GESTURES.filter(item => item !== ctx.actionKind && !(ctx.aimsPlayer && item !== 'pass')).map(item =>
          button(slot, `rekind-${item}`, GESTURE_NAME[item])
        )
        : [];
    case 'chain':
      return ctx.action ? GESTURES.map(item => button(slot, `chain-${item}`, CHAIN_NAME[item])) : [];
    default:
      return [];
  }
}

export function barButtons(slots: ToolbarSlot[], ctx: BarContext): BarButton[] {
  return slots.flatMap(slot => expandSlot(slot, ctx));
}

/** `team` vise `param:team`. Une vue `$…` et un champ déjà préfixé restent tels quels. */
export function fieldIdOf(id: string): string {
  if (id.startsWith('$') || id.startsWith('place:') || id.startsWith('param:') || id.startsWith('engine:') || id === 'style') return id;
  return `param:${id}`;
}
