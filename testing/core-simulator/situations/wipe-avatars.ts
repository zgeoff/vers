import type { World } from '../start-world';

// Wipes the avatars as a release with a new play format does, on the server and on the device.
export function wipeAvatars(world: World) {
  return world.wipeAvatars();
}
