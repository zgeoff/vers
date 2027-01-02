import { expect, test } from 'bun:test';
import { readScene } from './read-scene';

// the canvas of the test DOM gives no WebGL2, as a browser without it does
test.each([
  { title: 'neither WebGL2 nor WebGPU', gpu: undefined, scene: 'unsupported' },
  {
    title: 'WebGPU but no graphics card for it',
    gpu: { requestAdapter: () => Promise.resolve(null) },
    scene: 'unsupported',
  },
  {
    title: 'WebGPU alone',
    gpu: { requestAdapter: () => Promise.resolve({}) },
    scene: 'on',
  },
])('it answers $scene for a browser with $title', async (row) => {
  const scene = await readScene('on', {
    createCanvas: () => document.createElement('canvas'),
    gpu: row.gpu,
  });

  expect(scene).toBe(row.scene);
});

test('it leaves the scene off for a player who turned it off', async () => {
  const scene = await readScene('off', {
    createCanvas: () => document.createElement('canvas'),
    gpu: undefined,
  });

  expect(scene).toBe('off');
});
