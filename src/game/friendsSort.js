export type FriendSortEntry<T> = {
  request: T;
  friendId: string;
  displayName: string | null | undefined;
  online: boolean;
};

export type FriendSortGroups<T> = {
  provisional: FriendSortEntry<T>[];
  online: FriendSortEntry<T>[];
  offline: FriendSortEntry<T>[];
  ordered: FriendSortEntry<T>[];
};

function compareFriendNames<T>(a: FriendSortEntry<T>, b: FriendSortEntry<T>): number {
  const nameA = a.displayName?.trim() || '';
  const nameB = b.displayName?.trim() || '';
  if (!nameA && nameB) return 1;
  if (nameA && !nameB) return -1;
  if (nameA && nameB) {
    const byName = nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base', numeric: true });
    if (byName !== 0) return byName;
  }
  if (a.friendId < b.friendId) return -1;
  if (a.friendId > b.friendId) return 1;
  return 0;
}

export function groupAndSortFriends<T>(friends: FriendSortEntry<T>[]): FriendSortGroups<T> {
  const provisional = [...friends].sort(compareFriendNames);
  const online = provisional.filter(friend => friend.online);
  const offline = provisional.filter(friend => !friend.online);
  return {
    provisional,
    online,
    offline,
    ordered: [...online, ...offline],
  };
}
