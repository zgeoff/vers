import { ORPCError, implement } from '@orpc/server';
import { contract } from '@vers/game-contract';
import type { GameCalls, Sessions } from '@vers/play';
import { pickAppRefusal } from './pick-app-refusal';

interface PlayerContext {
  readonly app: string | null;
  readonly player: { readonly accountID: string; readonly sessionID: string };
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
    .use(async (options) => {
      try {
        return await options.next();
      } catch (error) {
        throw toCallError(error);
      }
    });

  const requireLiveSession = async (player: PlayerContext['player']) => {
    const session = await readSession(player);

    if (session.kind === 'ended') {
      throw new ORPCError('UNAUTHORIZED');
    }

    if (session.kind === 'unknown') {
      throw new ORPCError('SERVICE_UNAVAILABLE');
    }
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
    createAvatar: os.createAvatar.handler((options) =>
      game.createAvatar(options.context.player, options.input),
    ),
    listAvatars: os.listAvatars.handler((options) => game.listAvatars(options.context.player)),
    renameAvatar: os.renameAvatar.handler((options) =>
      game.renameAvatar(options.context.player, options.input),
    ),
    deleteAvatar: os.deleteAvatar.handler(async (options) => {
      const player = options.context.player;

      await requireLiveSession(player);

      return game.deleteAvatar(player, options.input);
    }),
    createSignInNumber: os.createSignInNumber.handler(async (options) => {
      const player = options.context.player;
      const observed = game.readSignInNumber(player);

      await requireLiveSession(player);

      return game.createSignInNumber(player, observed);
    }),
    takeDevice: os.takeDevice.handler(async (options) => {
      const player = options.context.player;
      const observed = game.readSignInNumber(player);

      await requireLiveSession(player);

      return game.takeDevice(player, options.input, observed);
    }),
    leaveDevice: os.leaveDevice.handler(async (options) => {
      const player = options.context.player;
      const observed = game.readSignInNumber(player);

      await requireLiveSession(player);

      return game.leaveDevice(player, options.input, observed);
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

  return error;
}
