/** Timeline des actions de joueur. Aucune lecture de YAML : la scène fournit des mètres. */

export interface ActionSpeed {
  run: number;
  dribble: number;
  pass: number;
  shoot: number;
}

/** Vitesses de repli, en m/s, quand un réglage ne donne pas la clé. */
export const ACTION_SPEED: ActionSpeed = { run: 7, dribble: 5, pass: 14, shoot: 20 };

const SPEED_KIND = ['run', 'dribble', 'pass', 'shoot'] as const;

/** Complète les vitesses. Une clé absente, nulle ou négative laisse la valeur de base. */
export function paceOf(base: ActionSpeed, over?: Partial<ActionSpeed> | null): ActionSpeed {
  const speed = { ...base };
  if (!over) return speed;
  for (const key of SPEED_KIND) {
    const value = over[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) speed[key] = value;
  }
  return speed;
}

/** Un ballon libre est pris si la course s'arrête à moins de cette distance, en mètres. */
export const CAPTURE = 1.5;

const MIN_TIME = 0.2;
const CYCLE = 1e5;

export interface Spot {
  x: number;
  y: number;
}

export interface PlayPlayerRef {
  team: string;
  name: string;
  /** `start` : à son placement. Un id : à la fin de cette action. Absent : au prochain besoin de balle. */
  at?: string;
}

export type PlayTarget = Spot | PlayPlayerRef;

export type ActionKind = 'run' | 'dribble' | 'pass' | 'shoot';

export interface PlayAction {
  kind: ActionKind;
  to: PlayTarget;
  via: Spot[];
  id?: string;
  wait?: number;
  with?: string;
  after?: string;
  duration?: number;
  /** Vitesse imposée, en m/s. Ignorée quand `duration` est écrit. */
  speed?: number;
  /** Id du point de rencontre, quand l'arrivée est un point lié. */
  link?: string;
  /** Point visé sur la cible : `end`, `start`, ou un coin (`sw`…). */
  linkAt?: string;
  /** `hold` retarde le départ. `float` garde le départ et occupe le temps jusqu'à l'autre. */
  meet?: 'hold' | 'float';
  ref: string;
}

export interface PlayPlayer {
  id: string;
  x: number;
  y: number;
  ball: boolean;
  actions: PlayAction[];
  /** Équipe écrite. Le numéro n’est pas l’identité : il ne sert qu’à viser une passe. */
  team?: string;
  name?: string;
}

export interface PlayBall {
  x: number;
  y: number;
  ref?: string;
}

export interface ResolvedAction {
  playerId: string;
  index: number;
  kind: ActionKind;
  ref: string;
  id?: string;
  start: number;
  end: number;
  from: Spot;
  to: Spot;
  via: Spot[];
  invalid?: string;
  /** Passe vers un joueur : la pointe est son point de réception. */
  aimed?: string;
  /** L'arrivée porte une liaison : un point lié, ou un joueur. */
  tied?: boolean;
  /** Cette extrémité est le point où une passe vers le joueur est reçue. */
  received?: 'start' | 'end';
  /** Une autre action lie son extrémité à celle-ci. */
  met?: 'start' | 'end';
}

export interface SamplePlayer {
  id: string;
  x: number;
  y: number;
}

export interface SampleBall {
  index: number;
  x: number;
  y: number;
  carrier: string | null;
  ref?: string;
}

export interface PlayResult {
  actions: ResolvedAction[];
  duration: number;
  errors: string[];
  sampleAt(time: number): { players: SamplePlayer[]; balls: SampleBall[] };
  possessionAt(playerId: string, time: number): boolean;
  /** Porte le ballon à un instant strictement après `time`. */
  holdsAfter(playerId: string, time: number): boolean;
}

export function isPlayerTarget(to: PlayTarget): to is PlayPlayerRef {
  return 'team' in to;
}

export function playerKey(team: string, name: string | number): string {
  return `${team}:${name}`;
}

/** Joueur visé par une passe. Le numéro désigne, il n’identifie pas : deux joueurs sans numéro restent distincts. */
function playerNamed(players: PlayPlayer[], team: string, name: string | number): PlayPlayer | undefined {
  const label = String(name).trim();
  if (label) {
    const named = players.find(item => item.team === team && item.name === label);
    if (named) return named;
  }
  return players.find(item => item.id === playerKey(team, name));
}

export function pathLength(points: Spot[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

export function pointAlong(points: Spot[], fraction: number): Spot {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  const total = pathLength(points);
  if (total < 1e-6) return { ...first };
  let remain = Math.max(0, Math.min(1, fraction)) * total;
  for (let i = 1; i < points.length; i += 1) {
    const step = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (remain <= step || i === points.length - 1) {
      const t = step < 1e-6 ? 1 : Math.max(0, Math.min(1, remain / step));
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t
      };
    }
    remain -= step;
  }
  return { ...points[points.length - 1] };
}

interface Slot {
  playerId: string;
  atAction: number;
  pos: Spot;
}

interface Node {
  playerId: string;
  index: number;
  action: PlayAction;
  from: Spot;
  to: Spot;
  via: Spot[];
  duration: number;
  start: number;
  end: number;
  invalid?: string;
  aimed?: string;
  slot?: Slot;
  wait: number;
  with?: string;
  after?: string;
  dropped?: boolean;
}

type Slice =
  | { kind: 'carry'; t0: number; t1: number; playerId: string }
  | { kind: 'fly'; t0: number; t1: number; from: Spot; to: Spot; via: Spot[] }
  | { kind: 'rest'; t0: number; t1: number; at: Spot };

interface LiveBall {
  index: number;
  ref?: string;
  carrier: string | null;
  x: number;
  y: number;
  t: number;
  slices: Slice[];
    flying: { t1: number; next: string | null; at: Spot; node: Node } | null;
}

function needsBall(kind: ActionKind): boolean {
  return kind !== 'run';
}

function durationOf(action: PlayAction, from: Spot, to: Spot, via: Spot[], speed: ActionSpeed): number {
  if (typeof action.duration === 'number' && action.duration >= 0) return Math.max(MIN_TIME, action.duration);
  const chosen = typeof action.speed === 'number' && action.speed > 0 ? action.speed : speed[action.kind];
  const pace = chosen > 0 ? chosen : ACTION_SPEED[action.kind];
  const length = pathLength([from, ...via, to]);
  return Math.max(MIN_TIME, length / pace);
}

/** Position de réception imposée. `start` est le placement ; un id est la fin de cette action. */
function receptionAt(player: PlayPlayer, at: string): { pos: Spot; atAction: number } | null {
  if (at === 'start') return { pos: { x: player.x, y: player.y }, atAction: 0 };
  let pos: Spot = { x: player.x, y: player.y };
  for (let index = 0; index < player.actions.length; index += 1) {
    const action = player.actions[index];
    if ((action.kind === 'run' || action.kind === 'dribble') && !isPlayerTarget(action.to)) pos = { ...action.to };
    if (action.id === at) return { pos: { ...pos }, atAction: index + 1 };
  }
  return null;
}

function slotsOf(player: PlayPlayer): Slot[] {
  let pos: Spot = { x: player.x, y: player.y };
  let has = player.ball;
  const slots: Slot[] = [];
  player.actions.forEach((action, index) => {
    if (needsBall(action.kind) && !has) {
      slots.push({ playerId: player.id, atAction: index, pos: { ...pos } });
      has = true;
    }
    if ((action.kind === 'run' || action.kind === 'dribble') && !isPlayerTarget(action.to)) pos = { ...action.to };
    if (action.kind === 'pass' || action.kind === 'shoot') has = false;
  });
  if (!has) slots.push({ playerId: player.id, atAction: player.actions.length, pos: { ...pos } });
  return slots;
}

/** Course ou conduite dont l'extrémité est le point de réception d'une passe vers un joueur. */
export function receptionHosts(players: PlayPlayer[]): { ref: string; end: 'start' | 'end'; pass: string }[] {
  const slots = new Map(players.map(player => [player.id, slotsOf(player)]));
  const used = new Map<string, number>();
  const hosts: { ref: string; end: 'start' | 'end'; pass: string }[] = [];
  for (const player of players) {
    for (const action of player.actions) {
      if (action.kind !== 'pass' || !isPlayerTarget(action.to)) continue;
      const aimed = playerKey(action.to.team, action.to.name);
      const who = playerNamed(players, action.to.team, action.to.name);
      let slot: Slot | undefined;
      if (action.to.at) {
        const placed = who ? receptionAt(who, action.to.at) : null;
        if (placed && who) slot = { playerId: who.id, atAction: placed.atAction, pos: placed.pos };
      } else {
        const list = who ? slots.get(who.id) || [] : [];
        const at = used.get(aimed) || 0;
        used.set(aimed, at + 1);
        slot = list[at];
      }
      if (!slot) continue;
      const actions = players.find(item => item.id === slot.playerId)?.actions || [];
      const prev = slot.atAction > 0 ? actions[slot.atAction - 1] : undefined;
      if (prev && (prev.kind === 'run' || prev.kind === 'dribble')) {
        hosts.push({ ref: prev.ref, end: 'end', pass: action.ref });
        continue;
      }
      const current = actions[slot.atAction];
      if (current) hosts.push({ ref: current.ref, end: 'start', pass: action.ref });
    }
  }
  return hosts;
}

function lay(players: PlayPlayer[], errors: string[], speed: ActionSpeed): { nodes: Node[]; byPlayer: Map<string, Node[]> } {
  const slots = new Map<string, Slot[]>();
  for (const player of players) slots.set(player.id, slotsOf(player));
  const used = new Map<string, number>();
  const nodes: Node[] = [];
  const byPlayer = new Map<string, Node[]>();
  for (const player of players) {
    let pos: Spot = { x: player.x, y: player.y };
    const mine: Node[] = [];
    player.actions.forEach((action, index) => {
      const via = action.via.map(spot => ({ ...spot }));
      let to: Spot = { ...pos };
      let aimed: string | undefined;
      let slot: Slot | undefined;
      let invalid: string | undefined;
      if (action.kind === 'pass' && isPlayerTarget(action.to)) {
        const address = playerKey(action.to.team, action.to.name);
        const who = playerNamed(players, action.to.team, action.to.name);
        if (!who) invalid = 'joueur inconnu';
        else if (action.to.at) {
          aimed = who.id;
          const placed = receptionAt(who, action.to.at);
          if (!placed) invalid = 'moment inconnu';
          else {
            to = placed.pos;
            slot = { playerId: who.id, atAction: placed.atAction, pos: placed.pos };
          }
        } else {
          aimed = who.id;
          const list = slots.get(who.id) || [];
          const at = used.get(address) || 0;
          used.set(address, at + 1);
          slot = list[at];
          if (!slot) invalid = 'pas de réception';
          else to = { ...slot.pos };
        }
      } else if (isPlayerTarget(action.to)) {
        invalid = 'la cible doit être un point';
      } else {
        to = { x: action.to.x, y: action.to.y };
      }
      const node: Node = {
        playerId: player.id,
        index,
        action,
        from: { ...pos },
        to,
        via,
        duration: durationOf(action, pos, to, via, speed),
        start: 0,
        end: 0,
        invalid,
        aimed,
        slot,
        wait: action.wait && action.wait > 0 ? action.wait : 0,
        with: action.with,
        after: action.after
      };
      if (invalid) errors.push(`${action.ref}: ${invalid}`);
      nodes.push(node);
      mine.push(node);
      if (action.kind === 'run' || action.kind === 'dribble') pos = { ...to };
    });
    byPlayer.set(player.id, mine);
  }
  return { nodes, byPlayer };
}

function breakCycles(nodes: Node[], byPlayer: Map<string, Node[]>, errors: string[]) {
  const byId = new Map<string, Node>();
  for (const node of nodes) {
    if (!node.action.id) continue;
    if (byId.has(node.action.id)) errors.push(`${node.action.ref}: id en double`);
    else byId.set(node.action.id, node);
  }
  for (const node of nodes) {
    if (!node.slot || !node.action.id) continue;
    const receiver = byPlayer.get(node.slot.playerId) || [];
    for (let i = 0; i <= node.slot.atAction && i < receiver.length; i += 1) {
      const step = receiver[i];
      if (step.with === node.action.id || step.after === node.action.id) {
        errors.push(`${step.action.ref}: boucle avec ${node.action.id}`);
        step.invalid = step.invalid || 'boucle';
        if (step.with === node.action.id) step.with = undefined;
        if (step.after === node.action.id) step.after = undefined;
        step.dropped = true;
      }
    }
  }
  return byId;
}

function chainReady(node: Node, prev: Node | undefined, byId: Map<string, Node>, errors: string[]): number {
  let base = 0;
  if (node.with) {
    const ref = byId.get(node.with);
    if (!ref) errors.push(`${node.action.ref}: with inconnu`);
    else base = ref.start;
  } else if (node.after) {
    const ref = byId.get(node.after);
    if (!ref) errors.push(`${node.action.ref}: after inconnu`);
    else base = ref.end;
  } else if (prev) {
    const released = prev.action.kind === 'pass' || prev.action.kind === 'shoot';
    base = released ? prev.start : prev.end;
  }
  return base + node.wait;
}

function reachOf(slot: Slot, byPlayer: Map<string, Node[]>): number {
  if (slot.atAction <= 0) return 0;
  const prev = (byPlayer.get(slot.playerId) || [])[slot.atAction - 1];
  return prev ? prev.end : 0;
}

/** La course ou la conduite qui précède la réception retarde son propre départ. */
function hostHolds(slot: Slot, byPlayer: Map<string, Node[]>): boolean {
  if (slot.atAction <= 0) return false;
  const prev = (byPlayer.get(slot.playerId) || [])[slot.atAction - 1];
  if (!prev || prev.action.meet !== 'hold') return false;
  return prev.action.kind === 'run' || prev.action.kind === 'dribble';
}

/** Fin du geste qui vise l'id de celui-ci. Une course rencontre une passe ou un tir, et l'inverse. */
function partnerEnd(node: Node, nodes: Node[]): number | null {
  const id = node.action.id;
  if (!id) return null;
  const ownerRun = node.action.kind === 'run';
  const ownerBall = node.action.kind === 'pass' || node.action.kind === 'shoot';
  if (!ownerRun && !ownerBall) return null;
  let latest = -1;
  for (const other of nodes) {
    if (other === node || other.action.link !== id) continue;
    if (other.action.with === id || other.action.after === id) continue;
    const otherRun = other.action.kind === 'run';
    const otherBall = other.action.kind === 'pass' || other.action.kind === 'shoot';
    if (ownerBall && !otherRun) continue;
    if (ownerRun && !otherBall) continue;
    if (other.end > latest) latest = other.end;
  }
  return latest < 0 ? null : latest;
}

/** Heure où l'autre arrive au point de rencontre. Une passe vers un joueur utilise sa réception. */
function meetingArrival(node: Node, nodes: Node[], byPlayer: Map<string, Node[]>): number | null {
  const linked = partnerEnd(node, nodes);
  if (linked != null) return linked;
  if (node.slot && hostHolds(node.slot, byPlayer)) return null;
  if (node.slot) return reachOf(node.slot, byPlayer);
  return null;
}

function schedule(nodes: Node[], byPlayer: Map<string, Node[]>, byId: Map<string, Node>, errors: string[], hasBall: Set<string>) {
  const filled = new Map<string, Node>();
  for (const node of nodes) {
    if (node.slot) filled.set(`${node.slot.playerId}:${node.slot.atAction}`, node);
  }
  for (const node of nodes) node.end = node.duration;
  const limit = nodes.length + 4;
  for (let round = 0; round < limit; round += 1) {
    let changed = false;
    for (const node of nodes) {
      const mine = byPlayer.get(node.playerId) || [];
      const prev = node.index > 0 ? mine[node.index - 1] : undefined;
      let ready = chainReady(node, prev, byId, round === 0 ? errors : []);
      if (needsBall(node.action.kind)) {
        const pass = filled.get(`${node.playerId}:${node.index}`);
        // Le joueur qui part avec le ballon joue son premier geste sans attendre
        // une remise vers son placement. Sinon un un-deux se poursuit lui-même.
        const opening = node.index === 0 && hasBall.has(node.playerId);
        if (pass && !opening) ready = Math.max(ready, pass.end);
      }
      ready = Math.max(0, ready);
      const incoming = (node.action.kind === 'run' || node.action.kind === 'dribble') && node.action.meet === 'hold'
        ? filled.get(`${node.playerId}:${node.index + 1}`)
        : undefined;
      if (incoming) ready = Math.max(ready, incoming.end - node.duration);
      const arrival = meetingArrival(node, nodes, byPlayer);
      const stretch = node.action.meet === 'float' && node.action.duration == null && arrival != null;
      if (stretch && arrival != null) {
        const flight = Math.max(MIN_TIME, arrival - ready);
        if (Math.abs(node.duration - flight) > 1e-6) {
          node.duration = flight;
          changed = true;
        }
      } else if (arrival != null) {
        ready = Math.max(ready, arrival - node.duration);
      }
      const nextStart = ready > node.start + 1e-6 ? ready : node.start;
      const nextEnd = nextStart + node.duration;
      if (nextStart > node.start + 1e-6 || Math.abs(nextEnd - node.end) > 1e-6) {
        node.start = nextStart;
        node.end = nextEnd;
        changed = true;
      }
    }
    if (!changed) return;
  }
  for (const node of nodes) {
    if (node.start < CYCLE) continue;
    node.invalid = node.invalid || 'boucle';
    errors.push(`${node.action.ref}: boucle`);
    node.start = 0;
    node.end = node.duration;
  }
}

function playerAt(nodes: Node[], player: PlayPlayer, time: number): Spot {
  let pos: Spot = { x: player.x, y: player.y };
  const mine = nodes.filter(node => node.playerId === player.id).sort((a, b) => a.index - b.index);
  for (const node of mine) {
    if (time < node.start - 1e-9) return pos;
    const moves = node.action.kind === 'run' || node.action.kind === 'dribble';
    if (!moves) continue;
    if (time >= node.end - 1e-9) {
      pos = { ...node.to };
      continue;
    }
    const span = node.end - node.start || 1;
    return pointAlong([node.from, ...node.via, node.to], (time - node.start) / span);
  }
  return pos;
}

function settleBalls(
  players: PlayPlayer[],
  loose: PlayBall[],
  nodes: Node[],
  errors: string[]
): LiveBall[] {
  const balls: LiveBall[] = [];
  const carried = new Map<string, LiveBall>();
  players.forEach(player => {
    if (!player.ball) return;
    const ball: LiveBall = {
      index: balls.length,
      carrier: player.id,
      x: player.x,
      y: player.y,
      t: 0,
      slices: [],
      flying: null
    };
    balls.push(ball);
    carried.set(player.id, ball);
  });
  for (const free of loose) {
    balls.push({
      index: balls.length,
      ref: free.ref,
      carrier: null,
      x: free.x,
      y: free.y,
      t: 0,
      slices: [],
      flying: null
    });
  }
  const close = (ball: LiveBall, until: number) => {
    const t1 = Math.max(ball.t, until);
    if (t1 <= ball.t + 1e-9 && ball.slices.length) return;
    if (ball.carrier) ball.slices.push({ kind: 'carry', t0: ball.t, t1, playerId: ball.carrier });
    else ball.slices.push({ kind: 'rest', t0: ball.t, t1, at: { x: ball.x, y: ball.y } });
    ball.t = t1;
  };
  const holderOf = (id: string, except: LiveBall | null): LiveBall | undefined => {
    for (const ball of balls) {
      if (ball === except || ball.carrier !== id) continue;
      if (ball.flying && ball.flying.t1 > ball.t) continue;
      return ball;
    }
    return undefined;
  };
  type Ev = { t: number; ord: number; run: (ball: LiveBall) => void; ball: LiveBall | null; pick?: Node };
  const events: Ev[] = [];
  for (const node of nodes) {
    if (node.invalid && node.invalid !== 'boucle') continue;
    if (node.action.kind === 'pass' || node.action.kind === 'shoot') {
      events.push({
        t: node.start,
        ord: 1,
        ball: null,
        run: () => {
          const ball = carried.get(node.playerId);
          if (!ball || ball.flying) {
            node.invalid = node.invalid || "n'a pas le ballon";
            errors.push(`${node.action.ref}: ${node.invalid}`);
            return;
          }
          close(ball, node.start);
          carried.delete(node.playerId);
          ball.carrier = null;
          ball.flying = {
            t1: node.end,
            next: node.action.kind === 'pass' ? node.aimed || null : null,
            at: { ...node.to },
            node
          };
          ball.slices.push({
            kind: 'fly',
            t0: node.start,
            t1: node.end,
            from: { ...node.from },
            to: { ...node.to },
            via: node.via
          });
          ball.t = node.end;
          ball.x = node.to.x;
          ball.y = node.to.y;
        }
      });
      events.push({
        t: node.end,
        ord: 0,
        ball: null,
        run: () => {
          const ball = balls.find(item => item.flying?.node === node);
          if (!ball?.flying) return;
          const next = ball.flying.next;
          ball.flying = null;
          ball.t = node.end;
          ball.x = node.to.x;
          ball.y = node.to.y;
          if (next && holderOf(next, ball)) {
            node.invalid = node.invalid || 'a déjà le ballon';
            errors.push(`${node.action.ref}: ${node.invalid}`);
            ball.carrier = null;
            return;
          }
          ball.carrier = next;
          if (next) carried.set(next, ball);
        }
      });
    }
    if (node.action.kind === 'dribble') {
      events.push({
        t: node.start,
        ord: 2,
        ball: null,
        run: () => {
          if (carried.get(node.playerId)) return;
          node.invalid = node.invalid || "n'a pas le ballon";
          errors.push(`${node.action.ref}: ${node.invalid}`);
        }
      });
    }
    if (node.action.kind === 'run') {
      events.push({
        t: node.start,
        ord: 2,
        ball: null,
        run: () => {
          if (!carried.get(node.playerId)) return;
          node.invalid = node.invalid || 'a le ballon';
          errors.push(`${node.action.ref}: ${node.invalid}`);
        }
      });
      events.push({
        t: node.end,
        ord: 1,
        ball: null,
        pick: node,
        run: () => {
          if (node.invalid) return;
          if (carried.get(node.playerId)) return;
          const hit = balls.find(ball => {
            if (ball.carrier || ball.flying) return false;
            return Math.hypot(ball.x - node.to.x, ball.y - node.to.y) <= CAPTURE;
          });
          if (!hit) return;
          close(hit, node.end);
          hit.carrier = node.playerId;
          hit.x = node.to.x;
          hit.y = node.to.y;
          carried.set(node.playerId, hit);
        }
      });
    }
  }
  events.sort((a, b) => a.t - b.t || a.ord - b.ord);
  for (const event of events) event.run(event.ball as LiveBall);
  const horizon = Math.max(0, ...nodes.map(node => node.end), 0) + 1;
  for (const ball of balls) {
    if (ball.flying) {
      ball.flying = null;
    }
    close(ball, Math.max(ball.t, horizon));
  }
  return balls;
}

function sliceAt(ball: LiveBall, time: number): Slice | null {
  let found: Slice | null = null;
  for (const slice of ball.slices) {
    if (slice.t0 <= time + 1e-9 && time <= slice.t1 + 1e-9) found = slice;
  }
  return found;
}

export function resolvePlay(players: PlayPlayer[], balls: PlayBall[], speed: ActionSpeed = ACTION_SPEED): PlayResult {
  const errors: string[] = [];
  const { nodes, byPlayer } = lay(players, errors, speed);
  const byId = breakCycles(nodes, byPlayer, errors);
  schedule(nodes, byPlayer, byId, errors, new Set(players.filter(player => player.ball).map(player => player.id)));
  const live = settleBalls(players, balls, nodes, errors);
  const duration = Math.max(0, ...nodes.map(node => node.end), 0);
  const received = new Map(receptionHosts(players).map(item => [item.ref, item.end]));
  const met = new Map<string, 'start' | 'end'>();
  for (const node of nodes) {
    const id = node.action.link;
    const at = node.action.linkAt || '';
    if (!id || at.startsWith('k')) continue;
    if (!nodes.some(item => item.action.id === id) && !players.some(item => item.id === id)) continue;
    met.set(id, at === 'start' ? 'start' : 'end');
  }
  const actions: ResolvedAction[] = nodes.map(node => ({
    playerId: node.playerId,
    index: node.index,
    kind: node.action.kind,
    ref: node.action.ref,
    id: node.action.id,
    start: node.start,
    end: node.end,
    from: node.from,
    to: node.to,
    via: node.via,
    invalid: node.invalid,
    aimed: node.aimed,
    tied: Boolean(node.action.link && (nodes.some(item => item.action.id === node.action.link) || players.some(item => item.id === node.action.link))) || Boolean(node.aimed) || isPlayerTarget(node.action.to),
    received: received.get(node.action.ref),
    met: node.action.id ? met.get(node.action.id) : undefined
  }));
  return {
    actions,
    duration,
    errors,
    sampleAt(time: number) {
      const t = Math.max(0, time);
      return {
        players: players.map(player => ({ id: player.id, ...playerAt(nodes, player, t) })),
        balls: live.map(ball => {
          const slice = sliceAt(ball, t);
          if (slice?.kind === 'fly') {
            const span = slice.t1 - slice.t0 || 1;
            const at = pointAlong([slice.from, ...slice.via, slice.to], (t - slice.t0) / span);
            return { index: ball.index, x: at.x, y: at.y, carrier: null, ref: ball.ref };
          }
          if (slice?.kind === 'carry') {
            const who = players.find(player => player.id === slice.playerId);
            const at = who ? playerAt(nodes, who, t) : { x: ball.x, y: ball.y };
            return { index: ball.index, x: at.x, y: at.y, carrier: slice.playerId, ref: ball.ref };
          }
          if (slice?.kind === 'rest') return { index: ball.index, x: slice.at.x, y: slice.at.y, carrier: null, ref: ball.ref };
          return { index: ball.index, x: ball.x, y: ball.y, carrier: ball.carrier, ref: ball.ref };
        })
      };
    },
    possessionAt(playerId: string, time: number) {
      const t = Math.max(0, time);
      return live.some(ball => {
        const slice = sliceAt(ball, t);
        return slice?.kind === 'carry' && slice.playerId === playerId;
      });
    },
    holdsAfter(playerId: string, time: number) {
      const t = Math.max(0, time);
      return live.some(ball => ball.slices.some(slice =>
        slice.kind === 'carry' && slice.playerId === playerId && slice.t1 > t + 1e-9
      ));
    }
  };
}
