import type { AvatarRow, Draft } from '../types';

export function writeAvatar(draft: Draft, value: AvatarRow) {
  draft.puts.push({ table: 'avatar', id: [value.avatar.identity.avatarID], value });
}
