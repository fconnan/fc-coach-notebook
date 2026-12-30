import assert from 'node:assert/strict';
import { addressPath, parseAddress } from './addressPath';
import { freeSlug } from './exerciseFile';
import { matchNamed, siblingSlugs, slugOf } from './idFolders';
import { selectPages } from '../export/select';

const practice = parseAddress('/library/s-opposer-a-la-progression/cadrer-et-orienter/mise-en-train');
assert.deepEqual(practice, {
  door: 'repertoire',
  area: 'themes',
  item: 's-opposer-a-la-progression',
  child: 'cadrer-et-orienter',
  exercise: 'mise-en-train'
});
assert.equal(addressPath(practice!), '/library/s-opposer-a-la-progression/cadrer-et-orienter/mise-en-train');

const legacy = parseAddress('/repertoire/phase-uuid/principle-uuid');
assert.equal(legacy?.door, 'repertoire');
assert.equal(addressPath(legacy!), '/library/phase-uuid/principle-uuid');

const dated = parseAddress('/seasons/2026-2027/u14g/2026-12-01');
assert.equal(dated?.exercise, '2026-12-01');
assert.equal(addressPath(dated!), '/seasons/2026-2027/u14g/2026-12-01');

const oldSeason = parseAddress('/season/8116f8f0-0a77-4673-b1b2-f1a06af10aff/session-uuid');
assert.equal(oldSeason?.item, '8116f8f0-0a77-4673-b1b2-f1a06af10aff');
assert.equal(addressPath(oldSeason!), '/seasons/8116f8f0-0a77-4673-b1b2-f1a06af10aff/session-uuid');

const player = parseAddress('/seasons/2026-2027/u14g/players/ilan/2026-10-01');
assert.equal(player?.player, 'ilan');
assert.equal(player?.exercise, '2026-10-01');
assert.equal(addressPath(player!), '/seasons/2026-2027/u14g/players/ilan/2026-10-01');

const kit = parseAddress('/elements/equipment/ball');
assert.equal(addressPath(kit!), '/components/equipment/ball');
assert.equal(addressPath(parseAddress('/components')!), '/components');
assert.equal(addressPath(parseAddress('/components/equipment')!), '/components/equipment');

const settings = parseAddress('/settings');
assert.equal(settings?.settings, true);
assert.equal(settings?.door, '');
assert.equal(addressPath(settings!), '/settings');
assert.equal(parseAddress('/')?.settings, undefined);
assert.equal(parseAddress('/')?.coach, undefined);
assert.equal(addressPath(parseAddress('/')!), '/');

const coachHome = parseAddress('/home/ia');
assert.equal(coachHome?.coach, 'ia');
assert.equal(coachHome?.door, '');
assert.equal(addressPath(coachHome!), '/home/ia');

const coachLibrary = parseAddress('/home/pierre-connan/library/phase');
assert.equal(coachLibrary?.coach, 'pierre-connan');
assert.equal(coachLibrary?.door, 'repertoire');
assert.equal(coachLibrary?.item, 'phase');
assert.equal(addressPath(coachLibrary!), '/home/pierre-connan/library/phase');

const component = parseAddress('/settings/components/equipment/ball');
assert.equal(component?.door, 'elements');
assert.equal(component?.item, 'equipment/ball');
assert.equal(addressPath(component!), '/components/equipment/ball');
assert.equal(addressPath(parseAddress('/components/equipment/ball')!), '/components/equipment/ball');

const phases = [{ id: 'phase-uuid', name: 'S’opposer à la progression' }];
assert.equal(slugOf(phases, 'phase-uuid'), 's-opposer-a-la-progression');
assert.equal(matchNamed(phases, 's-opposer-a-la-progression')?.id, 'phase-uuid');
assert.equal(matchNamed(phases, 'phase-uuid')?.id, 'phase-uuid');
assert.deepEqual([...siblingSlugs([
  { id: 'a', name: 'Attaque' },
  { id: 'b', name: 'Attaque' }
]).values()], ['attaque', 'attaque-2']);

assert.equal(freeSlug('Cadrer et orienter', []), 'cadrer-et-orienter');
assert.equal(freeSlug('Cadrer et orienter', ['cadrer-et-orienter']), 'cadrer-et-orienter-2');
assert.equal(freeSlug('Cadrer et orienter', ['cadrer-et-orienter', 'cadrer-et-orienter-2']), 'cadrer-et-orienter-3');

const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
assert.deepEqual(selectPages(pages, ['b']), [{ id: 'b' }]);
assert.deepEqual(selectPages(pages, []), pages);
assert.deepEqual(selectPages(pages), pages);

console.log('stem ok');
