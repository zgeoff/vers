import { expect, test } from 'bun:test';
import { collectPlayFeatures } from './collect-play-features';

test('it gives a completely offline avatar no feature that needs a server', () => {
  const features = collectPlayFeatures(
    [
      { name: 'market', needsServer: true },
      { name: 'shop', needsServer: false },
    ],
    'offline',
  );

  expect(features).toStrictEqual([{ name: 'shop', needsServer: false }]);
});

test('it gives an avatar of an account every feature', () => {
  const features = collectPlayFeatures(
    [
      { name: 'market', needsServer: true },
      { name: 'shop', needsServer: false },
    ],
    'account',
  );

  expect(features).toStrictEqual([
    { name: 'market', needsServer: true },
    { name: 'shop', needsServer: false },
  ]);
});
