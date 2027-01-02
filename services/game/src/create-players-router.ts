import { ORPCError, implement } from '@orpc/server';
import { pickTokenUse } from '@vers/caller';
import type { Caller } from '@vers/caller';
import { contract } from '@vers/game-contract';
import type { GameCalls, Sessions } from '@vers/play';
import { pickAppRefusal } from './pick-app-refusal';

interface PlayerContext {
  readonly app: string | null;
  readonly player: Omit<Extract<Caller, { kind: 'player' }>, 'kind'>;
}

export function createPlayersRouter(
  game: GameCalls['players'],
  readSession: Sessions['readSession'],
) {
  const os = implement(contract.players)
    .$context<PlayerContext>()
    .use((options) => {
      const refusal = pickAppRefusal(options.context.app);

      if (refusal) {
        throw new ORPCError(refusal);
      }

      return options.next();
    })
    .use((options) => {
      if (options.context.player.use !== pickTokenUse(options.path.join('.'))) {
        throw new ORPCError('FORBIDDEN');
      }

      return options.next();
    })
    .use(async (options) => {
      try {
        return await options.next();
      } catch (error) {
        throw toCallError(error);
      }
    });

  const checkSession = async (player: PlayerContext['player']) => {
    const check = game.openSessionCheck(player);

    const session = await readSession({
      accountID: player.accountID,
      sessionID: player.sessionID,
    });

    if (session.kind === 'ended') {
      throw new ORPCError('UNAUTHORIZED');
    }

    if (session.kind === 'unknown') {
      throw new ORPCError('SERVICE_UNAVAILABLE');
    }

    return { ...check, isQA: session.isQA };
  };

  return {
    deliver: os.deliver.handler((options) => game.deliver(options.context.player, options.input)),
    openAvatar: os.openAvatar.handler((options) =>
      game.openAvatar(options.context.player, options.input),
    ),
    readRecords: os.readRecords.handler((options) =>
      game.readRecords(options.context.player, options.input),
    ),
    revealNodes: os.revealNodes.handler((options) =>
      game.revealNodes(options.context.player, options.input),
    ),
    readContent: os.readContent.handler((options) =>
      game.readContent(options.context.player, options.input),
    ),
    readRulesFile: os.readRulesFile.handler((options) =>
      game.readRulesFile(options.context.player, options.input),
    ),
    readRewards: os.readRewards.handler((options) =>
      game.readRewards(options.context.player, options.input),
    ),
    readGoods: os.readGoods.handler((options) =>
      game.readGoods(options.context.player, options.input),
    ),
    readNames: os.readNames.handler((options) =>
      game.readNames(options.context.player, options.input),
    ),
    prepareGear: os.prepareGear.handler((options) =>
      game.prepareGear(options.context.player, options.input),
    ),
    returnGear: os.returnGear.handler((options) =>
      game.returnGear(options.context.player, options.input),
    ),
    createAvatar: os.createAvatar.handler((options) =>
      game.createAvatar(options.context.player, options.input),
    ),
    listAvatars: os.listAvatars.handler((options) => game.listAvatars(options.context.player)),
    renameAvatar: os.renameAvatar.handler((options) =>
      game.renameAvatar(options.context.player, options.input),
    ),
    deleteAvatar: os.deleteAvatar.handler(async (options) => {
      const player = options.context.player;

      const check = await checkSession(player);

      return game.deleteAvatar(player, options.input, check);
    }),
    createSignInNumber: os.createSignInNumber.handler(async (options) => {
      const player = options.context.player;

      const check = await checkSession(player);

      return game.createSignInNumber(player, check);
    }),
    takeDevice: os.takeDevice.handler(async (options) => {
      const player = options.context.player;

      const check = await checkSession(player);

      return game.takeDevice(player, options.input, check);
    }),
    leaveDevice: os.leaveDevice.handler(async (options) => {
      const player = options.context.player;

      const check = await checkSession(player);

      return game.leaveDevice(player, options.input, check);
    }),
  };
}

function toCallError(error: unknown) {
  if (error instanceof Error && error.message === 'UNAUTHORIZED') {
    return new ORPCError('UNAUTHORIZED', { cause: error });
  }

  if (error instanceof Error && error.message === 'NOT_FOUND') {
    return new ORPCError('NOT_FOUND', { cause: error });
  }

  if (error instanceof Error && error.message === 'BAD_REQUEST') {
    return new ORPCError('BAD_REQUEST', { cause: error });
  }

  if (error instanceof Error && error.message === 'SERVICE_UNAVAILABLE') {
    return new ORPCError('SERVICE_UNAVAILABLE', { cause: error });
  }

  return error;
}
