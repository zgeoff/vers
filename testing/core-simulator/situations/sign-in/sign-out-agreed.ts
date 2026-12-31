import type { Device } from '@vers/device';
import type { World } from '../../start-world';

// Signs out as a player who was told how much is unsent, and agrees to lose it.
export async function signOutAgreed(world: World, device: Device) {
  const unsent = await world.store.readUnsentSummary('simulator');

  return device.signOut({ accountID: 'simulator', unsentFights: unsent.fights });
}
