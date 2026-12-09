import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, parseDocument, YAMLMap, YAMLSeq } from 'yaml';

const PAINT = ['via', 'arrow', 'wave', 'amp', 'phase', 'side', 'taper', 'neck', 'width', 'dash', 'ink'];

function filesIn(dir, match) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesIn(full, match));
    else if (match(name, full)) out.push(full);
  }
  return out;
}

function textOf(node) {
  if (isScalar(node)) return node.value;
  return undefined;
}

function num(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function playersOf(seq, out = []) {
  if (!isSeq(seq)) return out;
  for (const item of seq.items) {
    if (!isMap(item) || item.items.length !== 1 || !isScalar(item.items[0]?.key)) continue;
    const key = String(item.items[0].key.value ?? '');
    const value = item.items[0].value;
    if (!isMap(value)) continue;
    if (key === 'player') out.push(value);
    else if (key === 'group' || key.startsWith('group.')) playersOf(value.get('items', true), out);
  }
  return out;
}

function sameName(player, token) {
  return String(textOf(player.get('name', true)) ?? '') === String(token);
}

/** Ancienne règle : l'équipe bleue d'abord, sinon le premier joueur de ce numéro. */
function resolvePlayer(players, token) {
  return players.find(player => sameName(player, token) && textOf(player.get('team', true)) === 'blue')
    || players.find(player => sameName(player, token));
}

function refOf(players, token) {
  if (token && typeof token === 'object' && !Array.isArray(token)) return null;
  const player = resolvePlayer(players, token);
  if (!player) return null;
  const team = textOf(player.get('team', true));
  const name = textOf(player.get('name', true));
  if (typeof team !== 'string' || (typeof name !== 'string' && typeof name !== 'number')) return null;
  return { team, name };
}

function linkRef(link) {
  const text = String(link ?? '');
  const cut = text.indexOf(':');
  if (cut <= 0) return null;
  const team = text.slice(0, cut);
  const raw = text.slice(cut + 1);
  if (!team || !raw) return null;
  return { team, name: /^-?\d+$/.test(raw) ? Number(raw) : raw };
}

function pointMap(x, y) {
  const spot = new YAMLMap();
  spot.flow = true;
  spot.set('x', x);
  spot.set('y', y);
  return spot;
}

function playerMap(ref) {
  const spot = new YAMLMap();
  spot.flow = true;
  spot.set('team', ref.team);
  spot.set('name', ref.name);
  return spot;
}

function targetOf(players, value) {
  if (isScalar(value)) return targetOf(players, value.value);
  if (isSeq(value) && value.items.length >= 2) {
    const x = num(textOf(value.items[0]), NaN);
    const y = num(textOf(value.items[1]), NaN);
    if (Number.isFinite(x) && Number.isFinite(y)) return pointMap(x, y);
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const ref = refOf(players, value) || linkRef(value);
    return ref ? playerMap(ref) : null;
  }
  if (!isMap(value)) return null;
  const link = textOf(value.get('link', true));
  if (link) {
    const ref = linkRef(link) || refOf(players, link);
    if (ref) return playerMap(ref);
  }
  if (value.has('x') && value.has('y')) return pointMap(num(textOf(value.get('x', true)), 0), num(textOf(value.get('y', true)), 0));
  return null;
}

function actionBody(players, travel) {
  const body = new YAMLMap();
  body.flow = true;
  const to = targetOf(players, isMap(travel) || isSeq(travel) ? travel : travel);
  if (!to) return null;
  body.set('to', to);
  if (isMap(travel)) {
    for (const key of PAINT) {
      if (travel.has(key)) body.set(key, travel.get(key, true));
    }
  }
  return body;
}

function pushAction(player, kind, body, wait, duration) {
  if (wait > 0) body.set('wait', round(wait));
  body.set('duration', round(duration));
  let actions = player.get('actions', true);
  if (!isSeq(actions)) {
    actions = new YAMLSeq();
    player.set('actions', actions);
  }
  const item = new YAMLMap();
  item.flow = true;
  item.set(kind, body);
  actions.add(item);
}

function arrowKind(id) {
  if (id === 'arrow.run') return 'run';
  if (id === 'arrow.pass') return 'pass';
  if (id === 'arrow.dribble' || id === 'arrow.zigzag') return 'dribble';
  return '';
}

function moveKind(move) {
  if (move.has('run')) return 'run';
  if (move.has('dribble')) return 'dribble';
  if (move.has('pass')) return 'pass';
  return '';
}

function convert(source) {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return null;
  const phases = doc.contents.get('phases', true);
  const items = doc.contents.get('items', true);
  if (!isSeq(phases) && !isSeq(items)) return null;
  const players = playersOf(items);
  const ballHolders = [];
  if (isSeq(items)) {
    for (let index = items.items.length - 1; index >= 0; index -= 1) {
      const item = items.items[index];
      if (!isMap(item) || item.items.length !== 1 || !isScalar(item.items[0]?.key)) continue;
      if (String(item.items[0].key.value ?? '') !== 'object.ball' || !isMap(item.items[0].value)) continue;
      const args = item.items[0].value;
      if (args.has('x') || args.has('y') || args.has('p') || args.has('pos')) continue;
      const token = textOf(args.get('player', true));
      if (token == null) continue;
      const player = resolvePlayer(players, token);
      if (player) ballHolders.push(player);
      items.items.splice(index, 1);
    }
  }
  for (const player of ballHolders) player.set('ball', true);
  if (!isSeq(phases)) {
    if (!ballHolders.length) return null;
    return doc.toString({ lineWidth: 0 });
  }
  const ends = new Map();
  const steps = new YAMLSeq();
  let cursor = 0;
  phases.items.forEach((phase, index) => {
    if (!isMap(phase)) return;
    const duration = num(textOf(phase.get('duration', true)), 4);
    const name = textOf(phase.get('name', true));
    const step = new YAMLMap();
    step.flow = true;
    step.set('name', typeof name === 'string' && name ? name : `Temps ${index + 1}`);
    step.set('at', round(cursor));
    steps.add(step);
    const stamp = (player, kind, travel) => {
      const body = actionBody(players, travel);
      if (!body) return;
      const ready = ends.get(player) || 0;
      const begin = Math.max(ready, cursor);
      pushAction(player, kind, body, begin - ready, duration);
      ends.set(player, begin + duration);
    };
    const moves = phase.get('moves', true);
    if (isSeq(moves)) {
      for (const move of moves.items) {
        if (!isMap(move)) continue;
        const kind = moveKind(move);
        if (!kind) continue;
        const token = textOf(move.get(kind === 'pass' ? 'from' : 'player', true));
        const player = token == null ? undefined : resolvePlayer(players, token);
        if (!player) continue;
        stamp(player, kind, move.get(kind, true));
      }
    }
    const drawn = phase.get('items', true);
    if (isSeq(drawn)) {
      for (const item of drawn.items) {
        if (!isMap(item) || item.items.length !== 1 || !isScalar(item.items[0]?.key)) continue;
        const kind = arrowKind(String(item.items[0].key.value ?? ''));
        const args = item.items[0].value;
        if (!kind || !isMap(args)) continue;
        const at = args.get('p', true);
        const link = isMap(at) ? textOf(at.get('link', true)) : undefined;
        const ref = linkRef(link) || (link ? refOf(players, link) : null);
        const player = ref ? players.find(entry => textOf(entry.get('team', true)) === ref.team && String(textOf(entry.get('name', true))) === String(ref.name)) : undefined;
        if (!player) continue;
        const travel = new YAMLMap();
        const toNode = args.get('to', true);
        if (isMap(toNode) && toNode.has('link')) travel.set('link', toNode.get('link', true));
        else if (isMap(toNode)) {
          if (toNode.has('x')) travel.set('x', toNode.get('x', true));
          if (toNode.has('y')) travel.set('y', toNode.get('y', true));
        }
        for (const key of PAINT) {
          if (args.has(key)) travel.set(key, args.get(key, true));
        }
        stamp(player, kind, travel);
      }
    }
    cursor += duration;
  });
  doc.contents.delete('phases');
  doc.contents.set('steps', steps);
  return doc.toString({ lineWidth: 0 });
}

const targets = [
  ...filesIn('data/library', name => name === 'schema.yaml'),
  ...filesIn('data/components/samples', name => name.endsWith('.yaml') || name.endsWith('.yml'))
];
let changed = 0;
for (const file of targets) {
  const source = readFileSync(file, 'utf8');
  if (!source.includes('phases:') && !source.includes('player:')) continue;
  const next = convert(source);
  if (!next || next === source) continue;
  writeFileSync(file, next.endsWith('\n') ? next : `${next}\n`);
  changed += 1;
  console.log(file);
}
console.log(`${changed} fichier(s)`);
