import type { DeviceRefusal } from '@vers/device-contract';
import { isWearFact } from '@vers/rules/contract';
import { queueRequest } from '../delivery/queue-request';
import { readAnswer } from '../delivery/read-answer';
import type { Run } from '../types';
import { findUsableRight } from './find-usable-right';
import type { GearAnswer } from './types';

interface WantedItem {
  readonly avatarID: string;
  readonly historyID: string;
  readonly itemID: string;
}

// Asks the game to keep an item for this device, unless it does already. The right's ID is saved
// before the call goes out, so a lost call is asked again with the same one.
export function prepareRight(run: Run, item: WantedItem): Promise<GearAnswer> {
  return queueRequest(run, () => askForRight(run, item), 'gearNetwork');
}

async function askForRight(run: Run, item: WantedItem): Promise<GearAnswer> {
  const store = run.writer.store;
  const itemID = item.itemID;
  const point = { avatarID: item.avatarID, historyID: item.historyID };

  const rights = await store.readRights(item.avatarID);

  if (findUsableRight(rights, itemID)) {
    return { kind: 'ready' };
  }

  const asked = await store.writeRight(point, { kind: 'ask', itemID });
  const saved = await store.readRights(item.avatarID);

  const right = saved.find((known) => known.itemID === itemID && known.state === 'asked');

  if (asked.kind !== 'saved' || !right || !run.writer.current()) {
    return buildUnsaved(asked.kind);
  }

  const rightID = right.rightID;

  const answer = await readAnswer(
    run,
    run.game.prepareGear({ ...point, deviceID: run.deviceID, itemID, rightID }),
  );

  if (!answer) {
    return refused('needs-connection');
  }

  if (answer.kind === 'refused') {
    await store.writeRight(point, { kind: 'drop', rightID });

    return refused('not-revealed');
  }

  if (!isWearFact(answer.fact)) {
    return refused('update-needed');
  }

  const written = await store.writeRight(point, { kind: 'answer', fact: answer.fact });

  return written.kind === 'saved' ? { kind: 'ready' } : buildUnsaved(written.kind);
}

function buildUnsaved(kind: 'cannot-save' | 'ended' | 'moved' | 'saved') {
  return kind === 'cannot-save'
    ? ({ kind: 'stopped', reason: kind } as const)
    : refused('waiting-for-server');
}

function refused(reason: DeviceRefusal) {
  return { kind: 'refused', reason } as const;
}
