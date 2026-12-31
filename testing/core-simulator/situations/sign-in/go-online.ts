import type { Device } from '@vers/device';
import type { World } from '../../start-world';
import { waitTurns } from '../wait-turns';

export async function goOnline(world: World, device: Device) {
  world.connect(true);

  await device.askForNews();

  await waitTurns();
}
