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
export function groupAndSortFriends<T>(friends: FriendSortEntry<T>[]): FriendSortGroups<T>;
