import type { GameAnswer, GameClient } from '@vers/device';
import type { z } from 'zod';
import { buildGameRequest } from './build-game-request';
import { gameReplies } from './game-replies';

export function createGameClient(
  origin: string,
  send: (request: Request) => Promise<Response>,
): GameClient {
  const call =
    <Name extends keyof GameClient, Value>(name: Name, schema: z.ZodType<Value>) =>
    async (...args: Parameters<GameClient[Name]>): Promise<GameAnswer<Value>> => {
      try {
        const result = await send(buildGameRequest(origin, name, args));

        if (result.status === 401) {
          return { kind: 'session-expired' };
        }

        if (result.status === 404) {
          return { kind: 'not-found' };
        }

        if (result.status === 426) {
          return { kind: 'app-outdated' };
        }

        if (!result.ok) {
          return { kind: 'no-answer' };
        }

        const data: unknown = await result.json();

        const value = schema.parse(data);

        return { kind: 'answered', value };
      } catch {
        return { kind: 'no-answer' };
      }
    };

  return {
    createSignInNumber: call('createSignInNumber', gameReplies.createSignInNumber),
    takeDevice: call('takeDevice', gameReplies.takeDevice),
    openAvatar: call('openAvatar', gameReplies.openAvatar),
    readRecords: call('readRecords', gameReplies.readRecords),
    revealNodes: call('revealNodes', gameReplies.revealNodes),
    readContent: call('readContent', gameReplies.readContent),
    readRulesFile: call('readRulesFile', gameReplies.readRulesFile),
    readRewards: call('readRewards', gameReplies.readRewards),
    readGoods: call('readGoods', gameReplies.readGoods),
    createAvatar: call('createAvatar', gameReplies.createAvatar),
    listAvatars: call('listAvatars', gameReplies.listAvatars),
    renameAvatar: call('renameAvatar', gameReplies.renameAvatar),
    deleteAvatar: call('deleteAvatar', gameReplies.deleteAvatar),
    leaveDevice: call('leaveDevice', gameReplies.leaveDevice),
    deliver: call('deliver', gameReplies.deliver),
  };
}
