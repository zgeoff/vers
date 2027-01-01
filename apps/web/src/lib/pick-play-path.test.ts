import { expect, test } from 'bun:test';
import { pickPlayPath } from './pick-play-path';

test.each([
  ['/activity', '/play/activity'],
  ['/avatar', '/play/avatar'],
  ['/avatars', '/play/avatars'],
  ['/avatars/create', '/play/avatars/create'],
  ['/codex', '/play/codex'],
  ['/explore', '/play/explore'],
  ['/explore/current', '/play/explore/current'],
  ['/explore/node/0_0', '/play/explore/node/0_0'],
  ['/market', '/play/market'],
  ['/respite', '/play/respite'],
  ['/Respite', '/play/respite'],
  ['/settings', '/play/settings'],
  ['/stash?sort=new', '/play/stash?sort=new'],
  ['/stash#top', '/play/stash#top'],
])('it moves %s to %s', (path, moved) => {
  expect(pickPlayPath(path)).toBe(moved);
});

test.each(['/', '/play', '/play/explore', '/login', '/account', '/avatar-list', '/help/avatar'])(
  'it moves no other path, such as %s',
  (path) => {
    expect(pickPlayPath(path)).toBeNull();
  },
);
