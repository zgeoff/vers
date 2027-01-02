import { expect, test } from 'bun:test';
import { readScene } from './read-scene';

// the canvas of the test DOM gives no WebGL2, as a browser without it does
test.each([
  { title: 'says that a browser with no WebGL2 cannot draw', setting: 'on', scene: 'unsupported' },
  { title: 'leaves the scene off for a player who turned it off', setting: 'off', scene: 'off' },
] as const)('it $title', (row) => {
  const scene = readScene(row.setting, () => document.createElement('canvas'));

  expect(scene).toBe(row.scene);
});
