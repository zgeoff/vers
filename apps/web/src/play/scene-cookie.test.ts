import { expect, test } from 'bun:test';
import { buildSceneCookie, pickScene } from './scene-cookie';

test.each(['off', 'on'] as const)('it reads back a scene that the server sent as %s', (scene) => {
  const cookie = new Bun.Cookie(buildSceneCookie(scene));

  expect(pickScene(`session=abc; ${cookie.name}=${cookie.value}`)).toBe(scene);
});

test('it draws the scene for a browser that was told nothing', () => {
  expect(pickScene('')).toBe('on');
});
