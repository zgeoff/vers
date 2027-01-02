import { expect, test } from 'bun:test';
import { collectMenuFeatures } from './collect-menu-features';

test('it offers a completely offline avatar no feature that needs a server', () => {
  const features = collectMenuFeatures(
    [
      { name: 'market', needsServer: true },
      { name: 'shop', needsServer: false },
    ],
    'offline',
  );

  expect(features).toStrictEqual([{ name: 'shop', needsServer: false }]);
});

test('it offers an avatar of an account every feature', () => {
  const features = collectMenuFeatures(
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
