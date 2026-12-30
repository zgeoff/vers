import { expect, test } from 'bun:test';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { Mesh, Object3D } from 'three';
import invariant from 'tiny-invariant';
import { setCompletedNodeProjections } from '../state/set-completed-node-projections';
import { setViewport } from '../state/set-viewport';
import { FogOfWar } from './fog-of-war';

function setupTest() {
  return {
    // duck-typed stand-in for `instanceof Mesh`: the test renderer constructs objects from a
    // different copy of three than this file imports, so `instanceof` never matches
    isMesh: (object: Object3D): object is Mesh => 'isMesh' in object && object.isMesh === true,
  };
}

test('it renders nothing until reveal sources and a viewport exist', async () => {
  const renderer = await ReactThreeTestRenderer.create(<FogOfWar />);

  expect(renderer.scene.children).toHaveLength(0);

  await renderer.unmount();
});

test('it covers the viewport with one transparent fog plane', async () => {
  const ctx = setupTest();

  setViewport({ maxCX: 2, maxCY: 2, minCX: -2, minCY: -2 });
  setCompletedNodeProjections(new Set(), [{ coord: [0, 0], radius: 1 }]);

  const renderer = await ReactThreeTestRenderer.create(<FogOfWar />);

  expect(renderer.scene.children).toHaveLength(1);

  const plane = renderer.scene.children[0]!.instance;

  invariant(ctx.isMesh(plane), 'the sole child is the fog plane');

  expect(plane.material).toMatchObject({ depthWrite: false, transparent: true });
  expect(plane.geometry.getAttribute('position').count).toBe(4);
  expect(plane.geometry.index?.count).toBe(6);

  await renderer.unmount();
});

test('it lays the plane over the viewport on the first render', async () => {
  const ctx = setupTest();

  setViewport({ maxCX: 2, maxCY: 2, minCX: -2, minCY: -2 });
  setCompletedNodeProjections(new Set(), [{ coord: [0, 0], radius: 1 }]);

  const renderer = await ReactThreeTestRenderer.create(<FogOfWar />);

  const plane = renderer.scene.children[0]!.instance;

  invariant(ctx.isMesh(plane), 'the sole child is the fog plane');
  invariant(plane.geometry.boundingSphere, 'the plane has bounds once its corners are set');

  expect(plane.geometry.boundingSphere.radius).toBePositive();

  await renderer.unmount();
});

test('it keeps one mesh and one material across pans so the shader never recompiles', async () => {
  const ctx = setupTest();

  setViewport({ maxCX: 2, maxCY: 2, minCX: -2, minCY: -2 });
  setCompletedNodeProjections(new Set(), [{ coord: [0, 0], radius: 1 }]);

  const renderer = await ReactThreeTestRenderer.create(<FogOfWar />);

  const plane = renderer.scene.children[0]!.instance;

  invariant(ctx.isMesh(plane), 'the sole child is the fog plane');

  const material = plane.material;

  await ReactThreeTestRenderer.act(() => {
    setViewport({ maxCX: 3, maxCY: 3, minCX: -1, minCY: -1 });

    return Promise.resolve();
  });

  expect(renderer.scene.children[0]!.instance).toBe(plane);
  expect(plane.material).toBe(material);

  await ReactThreeTestRenderer.act(() => {
    setViewport({ maxCX: 40, maxCY: 3, minCX: 24, minCY: -1 });

    return Promise.resolve();
  });

  expect(renderer.scene.children[0]!.instance).toBe(plane);
  expect(plane.material).toBe(material);

  await renderer.unmount();
});
