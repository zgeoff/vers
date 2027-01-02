import { expect, test } from 'bun:test';
import { readScene } from './read-scene';

test.each([
  { title: 'says that a browser with no WebGL2 cannot draw', setting: 'on', scene: 'unsupported' },
  { title: 'leaves the scene off for a player who turned it off', setting: 'off', scene: 'off' },
] as const)('it $title', (row) => {
  const scene = readScene(row.setting, () => null);

  expect(scene).toBe(row.scene);
});
