import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { isContentDocument } from '@vers/device';
import type { GameAnswer, GameClient } from '@vers/device';
import { playersContract } from '@vers/game-contract/players';
import { buildGearRowSchema, buildItemSchema } from '@vers/ledger-contract';
import type { GearRowOf } from '@vers/ledger-contract';
import { z } from 'zod';
import { createPlayerLink } from './create-player-link';
import { readGameAnswer } from './read-game-answer';

type Goods =
  Awaited<ReturnType<GameClient['readGoods']>> extends GameAnswer<infer Value> ? Value : never;

type StatName = Goods['gear'][number] extends GearRowOf<infer Stat> ? Stat : never;

interface GameClientOptions {
  // where the players' calls start, such as https://versidle.com/api/game
  readonly url: string;
  readonly statNames: ReadonlyArray<StatName>;
  readonly send: (request: Request) => Promise<Response>;
}

export function createGameClient(options: GameClientOptions): GameClient {
  const link = createPlayerLink(playersContract, options.url, options.send);
  const client: RouterContractClient<typeof playersContract> = createORPCClient(link);

  // the contract takes any short name as a stat, because its lib doesn't know the game's list
  const stat = z.enum(options.statNames);
  const items = z.array(buildItemSchema(stat));
  const gear = z.array(buildGearRowSchema(stat));

  const readContent = async (input: Parameters<GameClient['readContent']>[0]) => {
    const content = await client.readContent(input);

    if (!isContentDocument(content)) {
      throw new TypeError('The game sent content with no version');
    }

    return content;
  };

  const readRewards = async (input: Parameters<GameClient['readRewards']>[0]) => {
    const page = await client.readRewards(input);

    if (page.kind === 'restart') {
      return page;
    }

    const rewards = page.rewards.map((reward) => ({ ...reward, items: items.parse(reward.items) }));

    return { ...page, rewards };
  };

  const readGoods = async (input: Parameters<GameClient['readGoods']>[0]) => {
    const goods = await client.readGoods(input);

    return { ...goods, gear: gear.parse(goods.gear) };
  };

  return {
    deliver: (input) => readGameAnswer(client.deliver(input)),
    openAvatar: (input) => readGameAnswer(client.openAvatar(input)),
    readRecords: (input) => readGameAnswer(client.readRecords(input)),
    revealNodes: (input) => readGameAnswer(client.revealNodes(input)),
    readContent: (input) => readGameAnswer(readContent(input)),
    readRulesFile: (input) => readGameAnswer(client.readRulesFile(input)),
    readRewards: (input) => readGameAnswer(readRewards(input)),
    readGoods: (input) => readGameAnswer(readGoods(input)),
    createAvatar: (input) => readGameAnswer(client.createAvatar(input)),
    listAvatars: () => readGameAnswer(client.listAvatars()),
    renameAvatar: (input) => readGameAnswer(client.renameAvatar(input)),
    deleteAvatar: (input) => readGameAnswer(client.deleteAvatar(input)),
    createSignInNumber: () => readGameAnswer(client.createSignInNumber()),
    takeDevice: (input) => readGameAnswer(client.takeDevice(input)),
    leaveDevice: (input) => readGameAnswer(client.leaveDevice(input)),
  };
}
