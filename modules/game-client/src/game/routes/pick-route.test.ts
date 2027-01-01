import { expect, test } from 'bun:test';
import { listFeatures } from '../../feature-host/list-features';
import { pickRoute } from './pick-route';

test('it opens a node on the map', () => {
  expect(pickRoute('/explore/node/3_1')).toStrictEqual({
    path: '/explore',
    title: 'vers | Explore',
    presentation: 'focus',
    scene: 'worldmap',
    needsAvatar: true,
    Page: expect.any(Function),
  });
});

test('it leaves the scene behind a sheet as it was', () => {
  expect(pickRoute('/codex')).toStrictEqual({
    path: '/codex',
    title: 'vers | Codex',
    presentation: 'ambient',
    needsAvatar: false,
    Page: expect.any(Function),
  });
});

test('it has a page for each feature of the generated list', () => {
  const features = listFeatures();
  const routes = features.map((feature) => pickRoute(feature.path));

  expect(routes).toStrictEqual(
    features.map((feature) => ({
      path: feature.path,
      title: `vers | ${feature.screen.title}`,
      presentation: 'ambient',
      needsAvatar: true,
      Page: expect.any(Function),
    })),
  );
});

test.each(['/', '/explore/node/', '/nowhere'])('it has no screen for %s', (path) => {
  expect(pickRoute(path)).toBeNull();
});
