import { ORPCError, implement } from '@orpc/server';
import { contract } from '@vers/game-contract';
import type { CallsToGame } from '@vers/play';

export function createServicesRouter(game: CallsToGame) {
  const os = implement(contract.services);

  return {
    submit: os.submit.handler((options) => {
      const ledger = openLedger(game, options.input.feature);

      return ledger.submit(options.input.batch);
    }),
    readHold: os.readHold.handler((options) => {
      const ledger = openLedger(game, options.input.feature);

      return ledger.readHold(options.input.holdID);
    }),
    listHolds: os.listHolds.handler((options) => {
      const ledger = openLedger(game, options.input.feature);

      return ledger.listHolds(options.input.afterID);
    }),
    readItems: os.readItems.handler((options) => {
      const ledger = openLedger(game, options.input.feature);

      return ledger.readItems(options.input.itemIDs);
    }),
    readAccount: os.readAccount.handler((options) =>
      game.openAvatarLedger(options.input.avatarID).readAccount(),
    ),
    listGear: os.listGear.handler((options) =>
      game.openAvatarLedger(options.input.avatarID).listGear(options.input.afterID),
    ),
    readCompletion: os.readCompletion.handler((options) => {
      const input = options.input;

      return game.readCompletion(input.feature, input.avatarID, input.key);
    }),
    readItemContent: os.readItemContent.handler(() => game.readItemContent()),
    readReports: os.readReports.handler(async (options) => {
      const page = await game.readReports(options.input.after, options.input.limit);

      if (page.kind === 'unknown') {
        throw new ORPCError('SERVICE_UNAVAILABLE');
      }

      return page;
    }),
    readAccountID: os.readAccountID.handler(async (options) => {
      const owner = await game.readAccountID(options.input.avatarID);

      if (owner.kind === 'unknown') {
        throw new ORPCError('SERVICE_UNAVAILABLE');
      }

      return owner;
    }),
    readAvatarID: os.readAvatarID.handler(async (options) => {
      const avatar = await game.readAvatarID(options.input.name);

      if (avatar.kind === 'unknown') {
        throw new ORPCError('SERVICE_UNAVAILABLE');
      }

      return avatar;
    }),
  };
}

function openLedger(game: CallsToGame, feature: string) {
  try {
    return game.openLedger(feature);
  } catch (error) {
    throw error instanceof RangeError
      ? new ORPCError('BAD_REQUEST', { message: 'Unknown feature', cause: error })
      : error;
  }
}
