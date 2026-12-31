import assert from 'node:assert/strict';
import type { World } from '../../start-world';

// Signs the player in on another device, straight to the game, and opens the avatar there.
export async function signInAs(world: World, deviceID: string) {
  const ticket = await world.callGame((client) => client.createSignInNumber());

  const signInNumber = ticket.signInNumber;

  const taken = await world.callGame((client) =>
    client.takeDevice({ deviceID, signInNumber, histories: [] }),
  );

  assert.equal(taken.kind, 'taken');

  const opened = await world.callGame((client) =>
    client.openAvatar({ avatarID: world.id, deviceID, unsentIDs: [] }),
  );

  assert.ok(opened.kind === 'opened');

  return opened;
}
