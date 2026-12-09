import assert from 'node:assert/strict';
import { addressPath, parseAddress } from './addressPath';
import { freeSlug } from './exerciseFile';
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
assert.equal(addressPath(kit!), '/settings/components/equipment/ball');

assert.equal(freeSlug('Cadrer et orienter', []), 'cadrer-et-orienter');
assert.equal(freeSlug('Cadrer et orienter', ['cadrer-et-orienter']), 'cadrer-et-orienter-2');
assert.equal(freeSlug('Cadrer et orienter', ['cadrer-et-orienter', 'cadrer-et-orienter-2']), 'cadrer-et-orienter-3');

const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
assert.deepEqual(selectPages(pages, ['b']), [{ id: 'b' }]);
assert.deepEqual(selectPages(pages, []), pages);
assert.deepEqual(selectPages(pages), pages);

console.log('stem ok');
