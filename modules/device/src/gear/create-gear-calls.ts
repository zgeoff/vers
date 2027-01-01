import type { DeviceRefusal } from '@vers/device-contract';
import { collectWornIDs } from '@vers/rules/contract';
import { readWorn } from '../play/read-worn';
import type { Run, ScreenFeed, TapAnswer } from '../types';
import { findUsableRight } from './find-usable-right';
import { prepareRight } from './prepare-right';
import type { ChoiceTap, GearCalls } from './types';

interface GearParts {
  readonly getRun: () => Run | undefined;
  readonly pickNotRunning: () => DeviceRefusal;
  readonly tap: (choice: ChoiceTap) => Promise<TapAnswer>;

  // runs a task while no play is saved
  readonly enqueue: <T>(task: () => Promise<T>) => Promise<T>;
}

export function createGearCalls(
  screens: Pick<ScreenFeed, 'publishChange'>,
  parts: GearParts,
): GearCalls {
  const prepareGear: GearCalls['prepareGear'] = async (item) => {
    const run = parts.getRun();

    if (!run) {
      return { kind: 'refused', reason: parts.pickNotRunning() };
    }

    const avatarID = item.avatarID;

    const avatar = await run.writer.store.readAvatar(avatarID);

    if (!avatar || avatar.identity.accountID !== run.accountID) {
      return { kind: 'refused', reason: 'no-avatar-chosen' };
    }

    const historyID = avatar.identity.historyID;

    const answer = await prepareRight(run, { avatarID, historyID, itemID: item.itemID });

    if (answer.kind === 'ready') {
      screens.publishChange(avatarID);
    }

    return answer;
  };

  const releaseGear: GearCalls['releaseGear'] = (item) =>
    parts.enqueue(async () => {
      const run = parts.getRun();

      if (!run) {
        return { kind: 'moved' };
      }

      const store = run.writer.store;
      const avatarID = item.avatarID;

      const avatar = await store.readAvatar(avatarID);
      const worn = await readWorn(store, avatarID);
      const rights = await store.readRights(avatarID);

      const right = findUsableRight(rights, item.itemID);

      if (!avatar || right?.state !== 'ready' || collectWornIDs(worn).includes(item.itemID)) {
        return { kind: 'moved' };
      }

      const point = { avatarID, historyID: avatar.identity.historyID };

      const saved = await store.writeRight(point, { kind: 'retire', rightID: right.rightID });

      if (saved.kind === 'saved') {
        screens.publishChange(avatarID);
        run.notify();
      }

      return saved;
    });

  const writeChoice: GearCalls['writeChoice'] = async (choice) => {
    const itemID = choice.kind === 'wear' ? choice.body.itemID : null;
    const run = parts.getRun();

    if (!run || itemID === null) {
      return parts.tap(choice);
    }

    const store = run.writer.store;
    const avatarID = choice.avatarID;

    const account = await store.readAccount(run.accountID);
    const rights = await store.readRights(avatarID);

    if (account?.playingAvatarID !== avatarID || findUsableRight(rights, itemID)) {
      return parts.tap(choice);
    }

    const prepared = await prepareGear({ avatarID, itemID });

    if (prepared.kind !== 'ready') {
      return prepared;
    }

    const answer = await parts.tap(choice);

    // the avatar can't wear it after all, so nothing keeps it
    if (answer.kind !== 'written') {
      await releaseGear({ avatarID, itemID });
    }

    return answer;
  };

  return { prepareGear, releaseGear, writeChoice };
}
