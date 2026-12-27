import { openLink, unbuilt } from '@vers/caller';
import type { GameParts, RunningGame } from './types';

export async function startGame(parts: GameParts): Promise<RunningGame> {
  const running = await openLink(
    parts.link,
    {
      players: {
        deliver: unbuilt,
        openAvatar: unbuilt,
        readRecords: unbuilt,
        revealNodes: unbuilt,
        readContent: unbuilt,
        readRulesFile: unbuilt,
        readRewards: unbuilt,
        readGoods: unbuilt,
        createAvatar: unbuilt,
        listAvatars: unbuilt,
        renameAvatar: unbuilt,
        deleteAvatar: unbuilt,
        createSignInNumber: unbuilt,
        takeDevice: unbuilt,
        leaveDevice: unbuilt,
      },
      services: {
        openLedger: unbuilt,
        openAvatarLedger: unbuilt,
        readAccountID: unbuilt,
        readReports: unbuilt,
      },
      tools: {
        holds: { list: unbuilt, retry: unbuilt },
        content: { readLive: unbuilt, readContent: unbuilt, publishContent: unbuilt },
        addVersion: unbuilt,
      },
    },
    parts.file,
  );

  return { ...running, addVersion: unbuilt };
}
