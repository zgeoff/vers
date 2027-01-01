import { expect, test } from 'bun:test';
import { registerSatellite } from './register-satellite';
import { removeSatellite } from './remove-satellite';
import { useSatelliteStore } from './use-satellite-store';

test('it removes a registered satellite', () => {
  registerSatellite('avatar', 'viewer');
  removeSatellite('avatar');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(new Map());
});

test('it leaves other satellites untouched', () => {
  registerSatellite('avatar', 'viewer');
  registerSatellite('item', 'inspector');
  removeSatellite('avatar');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(new Map([['item', 'inspector']]));
});

test('it changes nothing when the id was never registered', () => {
  registerSatellite('avatar', 'viewer');
  removeSatellite('missing');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(new Map([['avatar', 'viewer']]));
});
