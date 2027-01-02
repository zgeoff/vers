import { PLAY_FORMAT } from '@vers/rules/contract';
import { createSettlement } from '../payment/create-settlement';
import { createPlayReports } from '../reports/create-play-reports';
import { createGameLedger } from '../storage/create-game-ledger';
import type { GameParts } from '../types';
import { createVersionStore } from '../versions/create-version-store';
import { leaveIdle } from './leave-idle';
import { removeRulesFiles } from './remove-rules-files';

type CopyParts = Pick<
  GameParts,
  'clock' | 'file' | 'keys' | 'limits' | 'random' | 'replay' | 'retired' | 'signer'
>;

// Turns a copy of a game's file into one that another device can take up. It pays every fight that
// was stored, leaves each avatar with nothing to go on with, and holds no code.
export async function finishCopy(parts: CopyParts): Promise<void> {
  const file = parts.file;
  const store = createVersionStore(file, PLAY_FORMAT);

  const opened = await createGameLedger(parts, store);

  const settlement = createSettlement({
    file,
    clock: parts.clock,
    ledger: opened.ledger,
    reports: createPlayReports(file),
    readRules: store.readRules,
    readStageKey: parts.keys.readStageKey,
    play: parts.replay.play,

    // nothing else has the copy open
    run: (_avatarID, work) => Promise.resolve(file.run(work)),
  });

  for (const avatarID of settlement.readPending()) {
    let pass = await settlement.runPass(avatarID);

    while (pass === 'settled') {
      pass = await settlement.runPass(avatarID);
    }

    if (pass !== 'idle' && pass !== 'held') {
      throw new Error(`A stored fight could not be paid in the copy: ${pass}`);
    }
  }

  file.run((tx) => {
    leaveIdle(tx);
    removeRulesFiles(tx);
  });
}
