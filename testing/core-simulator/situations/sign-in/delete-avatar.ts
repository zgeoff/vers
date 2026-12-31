import type { World } from '../../start-world';

// Deletes the world's avatar from another device, so this one hears of it from the game.
export function deleteAvatar(world: World) {
  return world.callGame((game) => game.deleteAvatar({ avatarID: world.id, name: 'Sage' }));
}
