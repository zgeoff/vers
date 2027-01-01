import { expect, test } from 'bun:test';
import { registerSatellite } from './register-satellite';
import { useSatelliteStore } from './use-satellite-store';

test("it adds a satellite's element under its id", () => {
  registerSatellite('avatar', 'viewer');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(new Map([['avatar', 'viewer']]));
});

test('it replaces the element registered under the same id', () => {
  registerSatellite('avatar', 'first');
  registerSatellite('avatar', 'second');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(new Map([['avatar', 'second']]));
});

test('it leaves other satellites untouched when registering a new id', () => {
  registerSatellite('avatar', 'viewer');
  registerSatellite('item', 'inspector');

  expect(useSatelliteStore.getState().satellites).toStrictEqual(
    new Map([
      ['avatar', 'viewer'],
      ['item', 'inspector'],
    ]),
  );
});
