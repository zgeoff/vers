import { expect, test } from 'bun:test';
import { pickRoute } from './pick-route';

test('it opens a node on the map', () => {
  expect(pickRoute('/explore/node/3_1')).toStrictEqual({
    screen: 'explore',
    title: 'vers | Explore',
    presentation: 'focus',
    scene: 'worldmap',
    needsAvatar: true,
    nodeID: '3_1',
  });
});

test('it leaves the scene behind a sheet as it was', () => {
  expect(pickRoute('/codex')).toStrictEqual({
    screen: 'codex',
    title: 'vers | Codex',
    presentation: 'ambient',
    needsAvatar: false,
  });
});

test.each(['/', '/market', '/explore/node/', '/nowhere'])('it has no screen for %s', (path) => {
  expect(pickRoute(path)).toBeNull();
});
