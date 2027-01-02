import { expect, test } from 'bun:test';
import { pickRedirect } from './pick-redirect';
import { pickRoute } from './pick-route';

test.each([
  { path: '/', activeAvatarID: 'sage', avatarCount: 1, to: '/respite' },
  { path: '/explore', activeAvatarID: 'sage', avatarCount: 1, to: null },
  { path: '/explore', activeAvatarID: null, avatarCount: 2, to: '/avatars' },
  { path: '/explore', activeAvatarID: null, avatarCount: 0, to: '/avatars/create' },
  { path: '/explore', activeAvatarID: null, avatarCount: null, to: null },
  { path: '/avatars', activeAvatarID: null, avatarCount: 0, to: null },
])('it sends a player on $path with avatar $activeAvatarID of $avatarCount to $to', (row) => {
  const to = pickRedirect({
    route: pickRoute(row.path, 'account'),
    activeAvatarID: row.activeAvatarID,
    avatarCount: row.avatarCount,
  });

  expect(to).toBe(row.to);
});
