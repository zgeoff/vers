import { collectWornIDs } from '@vers/rules/contract';
import { match } from 'ts-pattern';
import { queueRequest } from '../delivery/queue-request';
import { readAnswer } from '../delivery/read-answer';
import { readWorn } from '../play/read-worn';
import type { Run } from '../types';
import { findUsableRight } from './find-usable-right';
import { prepareRight } from './prepare-right';

// Gives back each right whose last use the game has, and asks for one to anything worn without it.
export async function syncRights(run: Run, avatarID: string): Promise<void> {
  const store = run.writer.store;

  const avatar = await store.readAvatar(avatarID);

  if (!avatar || avatar.sent.endedBy !== null || avatar.identity.accountID !== run.accountID) {
    return;
  }

  const point = { avatarID, historyID: avatar.identity.historyID };

  await queueRequest(run, () => returnDueRights(run, point), 'gearNetwork');

  const worn = await readWorn(store, avatarID);
  const rights = await store.readRights(avatarID);

  for (const itemID of collectWornIDs(worn)) {
    if (!findUsableRight(rights, itemID) && run.writer.current()) {
      await prepareRight(run, { ...point, itemID });
    }
  }
}

interface HistoryPoint {
  readonly avatarID: string;
  readonly historyID: string;
}

async function returnDueRights(run: Run, point: HistoryPoint) {
  const store = run.writer.store;

  const rights = await store.readDueRights(point.avatarID);

  for (const right of rights) {
    const rightID = right.rightID;

    // saved before the call, so a tap can't use a right that the game may already have back
    const saved = await store.writeRight(point, { kind: 'return', rightID });

    if (saved.kind !== 'saved' || !run.writer.current()) {
      continue;
    }

    const answer = await readAnswer(
      run,
      run.game.returnGear({ ...point, deviceID: run.deviceID, itemID: right.itemID, rightID }),
    );

    if (!answer) {
      return;
    }

    // the game refuses one that this history never had
    const kind = match(answer.kind)
      .with('returned', () => 'finish' as const)
      .with('refused', () => 'drop' as const)
      .exhaustive();

    await store.writeRight(point, { kind, rightID });
  }
}
