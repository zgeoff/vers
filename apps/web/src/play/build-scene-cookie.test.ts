import { expect, test } from 'bun:test';
import { buildSceneCookie } from './build-scene-cookie';
import { pickScene } from './pick-scene';

test.each([
  { scene: 'off', before: 'session=abc' },
  { scene: 'on', before: 'session=abc; vers-scene=off' },
] as const)('it changes the scene of a browser that holds "$before" to $scene', (row) => {
  const cookie = new Bun.Cookie(buildSceneCookie(row.scene, row.before) ?? '');

  expect(pickScene(`session=abc; ${cookie.name}=${cookie.value}`)).toBe(row.scene);
});

test.each([
  { scene: 'off', before: 'vers-scene=off' },
  { scene: 'on', before: '' },
] as const)(
  'it sends nothing to a browser that holds "$before" when the scene is $scene',
  (row) => {
    expect(buildSceneCookie(row.scene, row.before)).toBeNull();
  },
);
