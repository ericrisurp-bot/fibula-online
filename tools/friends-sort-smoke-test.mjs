import assert from 'node:assert/strict';
import { groupAndSortFriends } from '../src/game/friendsSort.js';

const entry = (friendId, displayName, online = false) => ({
  request: { id: `request-${friendId}` },
  friendId,
  displayName,
  online,
});

{
  const groups = groupAndSortFriends([
    entry('z-offline', 'Ágata', false),
    entry('b-online', 'bruno', true),
    entry('a-online', 'Carlos', true),
    entry('c-offline', 'Dora', false),
  ]);
  assert.deepEqual(groups.ordered.map(friend => friend.friendId), ['b-online', 'a-online', 'z-offline', 'c-offline']);
  assert.deepEqual(groups.online.map(friend => friend.displayName), ['bruno', 'Carlos']);
  assert.deepEqual(groups.offline.map(friend => friend.displayName), ['Ágata', 'Dora']);
}

{
  const groups = groupAndSortFriends([
    entry('id-b', 'bruno'),
    entry('id-c', 'Carlos'),
    entry('id-a', 'Ágata'),
    entry('id-ana-b', 'Ana'),
    entry('id-ana-a', 'ana'),
  ]);
  assert.deepEqual(groups.provisional.map(friend => friend.displayName), ['Ágata', 'ana', 'Ana', 'bruno', 'Carlos']);
  assert.deepEqual(groups.provisional.slice(1, 3).map(friend => friend.friendId), ['id-ana-a', 'id-ana-b']);
}

{
  const groups = groupAndSortFriends([
    entry('z-id', 'Mesmo nome'),
    entry('a-id', 'mesmo NOME'),
  ]);
  assert.deepEqual(groups.provisional.map(friend => friend.friendId), ['a-id', 'z-id']);
}

{
  const groups = groupAndSortFriends([
    entry('z', null),
    entry('b', 'Bruno'),
    entry('a', ''),
    entry('c', 'Ágata'),
  ]);
  assert.deepEqual(groups.provisional.map(friend => friend.friendId), ['c', 'b', 'a', 'z']);
}

{
  const groups = groupAndSortFriends([]);
  assert.deepEqual(groups.provisional, []);
  assert.deepEqual(groups.online, []);
  assert.deepEqual(groups.offline, []);
  assert.deepEqual(groups.ordered, []);
}

{
  const groups = groupAndSortFriends([entry('b', 'Bruno', true), entry('a', 'Ágata', true)]);
  assert.equal(groups.online.length, 2);
  assert.equal(groups.offline.length, 0);
}

{
  const groups = groupAndSortFriends([entry('b', 'Bruno'), entry('a', 'Ágata')]);
  assert.equal(groups.online.length, 0);
  assert.equal(groups.offline.length, 2);
}

console.log('Friends sort smoke test: OK');
