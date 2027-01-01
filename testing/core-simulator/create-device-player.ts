import assert from 'node:assert/strict';
import type { Device } from '@vers/device';
import { z } from 'zod';
import type { PlayerDevice } from './create-player-device';
import type { World } from './start-world';

type PlayedWorld = Pick<
  World,
  'accountID' | 'delayed' | 'id' | 'isCalling' | 'passTime' | 'recover' | 'signIns' | 'signedAway'
>;

const coreSchema = z.object({ xp: z.number() });

// A sign-in takes another try after each lost reply, killed service or dead tab. The limit is real time,
// because the clock stands still while a call runs or a service starts again.
const SIGN_IN_MS = 15_000;

// The player at one of their devices: they open its tab, choose the avatar, sign in and sign out.
export function createDevicePlayer(world: PlayedWorld, seat: PlayerDevice) {
  let device: Device | undefined;
  let isSigningIn = false;
  let opening: Promise<void> | undefined;
  const readAccount = () => seat.store.readAccount(world.accountID);

  const choose = async (active: Device) => {
    const account = await readAccount();

    if (!account || account.playingAvatarID === world.id) {
      return;
    }

    const isSaved = (await seat.store.readAvatar(world.id)) !== undefined;

    const chosen = await active.chooseAvatar(world.id);

    // only a first opening needs an answer, and a tab can die or lose the account while it chooses
    if (chosen.kind !== 'chosen' && isSaved && seat.isOpen() && !seat.killed()) {
      const left = await readAccount();

      assert.equal(left, undefined, JSON.stringify(chosen));
    }
  };

  const close = async () => {
    await seat.close();

    await opening;

    device = undefined;
  };

  // a device that a takeover or a sign-out emptied shows the sign-in page from then on
  const endSession = async () => {
    if (isSigningIn || !seat.isSignedIn()) {
      return;
    }

    const account = await readAccount();

    if (!account) {
      await seat.showLast();

      await close();

      seat.setSignedIn(false);
    }
  };

  const openSeat = async () => {
    device ??= await seat.open();

    await choose(device);
  };

  // a later step can open the tab again while the first opening waits for a held reply
  const open = async () => {
    if (!seat.isSignedIn()) {
      return;
    }

    opening ??= openSeat();

    try {
      await opening;
    } finally {
      opening = undefined;
    }
  };

  const readStage = async () => {
    const saved = await seat.store.readAvatar(world.id);

    if (!saved?.play.openStage) {
      return null;
    }

    const loaded = await seat.loader.load(saved.play.openStage.version.number);

    assert.equal(loaded.kind, 'loaded');

    return loaded.rules.readCore(saved.play.core).openStage;
  };

  const passRetry = async () => {
    await world.recover();

    // the held reply may be this sign-in's own, and time that jumps past a running call ends it
    if (!world.delayed() && !world.isCalling()) {
      await world.passTime(1000);
    }

    // the device works in real time between two calls
    await Bun.sleep(5);
  };

  const startSession = async () => {
    const deadline = performance.now() + SIGN_IN_MS;

    while (performance.now() < deadline) {
      if (seat.killed() || seat.hasEnded()) {
        await close();
      }

      await open();

      const account = await readAccount();

      if (account?.playingAvatarID === world.id) {
        return { kind: 'signed-in' } as const;
      }

      if (!account && seat.hasEnded() && !seat.killed()) {
        return { kind: 'refused', reason: 'later-sign-in-won' } as const;
      }

      if (!seat.connected()) {
        return { kind: 'refused', reason: 'needs-connection' } as const;
      }

      do {
        await passRetry();
      } while (world.delayed());
    }

    return { kind: 'stuck', reason: 'never-signed-in' } as const;
  };

  const signIn = async () => {
    const account = seat.isSignedIn() ? await readAccount() : undefined;

    // the player stays after a sign-out that got no answer
    if (account?.isLeaving === true && device) {
      if (seat.connected()) {
        world.signIns.push(seat.name);
      }

      return device.signIn();
    }

    if (seat.isSignedIn()) {
      return { kind: 'refused', reason: 'signed-in' } as const;
    }

    if (!seat.connected()) {
      return { kind: 'refused', reason: 'needs-connection' } as const;
    }

    world.signIns.push(seat.name);
    seat.setSignedIn(true);

    isSigningIn = true;

    try {
      return await startSession();
    } finally {
      isSigningIn = false;

      await endSession();
    }
  };

  // signs out as a player who was told how much is unsent, and agrees to lose it
  const signOut = async () => {
    if (!device) {
      return refuse();
    }

    const fights = await seat.store.readUnsentFights(world.id);

    const answer = await device.signOut({
      accountID: world.accountID,
      unsentFights: fights.length,
    });

    if (answer.kind !== 'more-unsent') {
      world.signedAway.push(...fights.map((fight) => fight.entryID));
    }

    await endSession();

    return answer;
  };

  // why a tap on this device goes nowhere
  const refuse = () =>
    ({
      kind: 'refused',
      reason: seat.isSignedIn() ? 'no-avatar-chosen' : 'signed-out',
    }) as const;

  const read = async () => {
    const local = await seat.store.readAvatar(world.id);

    const frame = seat.frame();

    const stage = await readStage();

    return {
      isSignedIn: seat.isSignedIn(),
      status: seat.status(),
      fight:
        stage && frame?.stageID === stage.id ? { stageID: stage.id, atMs: frame.frame.atMs } : null,
      xp: local && local.play.core !== null ? coreSchema.parse(local.play.core).xp : null,
      unsent: await seat.unsent(),
      told: seat.told,
    };
  };

  return {
    seat,
    active: () => device,
    open,
    close,
    endSession,
    readAccount,
    readStage,
    refuse,
    signIn,
    signOut,
    read,
  };
}

export type DevicePlayer = ReturnType<typeof createDevicePlayer>;
