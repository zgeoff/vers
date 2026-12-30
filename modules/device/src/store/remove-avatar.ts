import type { Draft } from '../types';

export function removeAvatar(draft: Draft, avatarID: string) {
  draft.removes.push(
    { table: 'avatar', ids: [[avatarID]] },
    { table: 'fact', under: [avatarID] },
    { table: 'link', under: [avatarID] },
    { table: 'place', under: [avatarID] },
    { table: 'record', under: [avatarID] },
    { table: 'step', under: [avatarID] },
  );
}
