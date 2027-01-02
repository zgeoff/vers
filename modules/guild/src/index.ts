import type { OnlineDeps, OnlineFeature } from '@vers/feature';
import { contract } from '@vers/guild-contract';
import { createGuildCalls } from './create-guild-calls';
import { rowSchema } from './row-schema';
import type { Row } from './types';

export function createGuild(deps: OnlineDeps): OnlineFeature<'guild', Row, typeof contract> {
  const guild = createGuildCalls(deps);

  return {
    id: 'guild',
    contract,
    rowSchema,
    faucetPerDay: [],
    figures: [],
    calls: {
      readGuild: (player) => Promise.resolve(guild.readGuild(player)),
      create: (player, input) => Promise.resolve(guild.create(player, input)),
      invite: guild.invite,
      accept: (player, input) => Promise.resolve(guild.accept(player, input)),
      decline: (player, input) => Promise.resolve(guild.decline(player, input)),
      handOver: (player, input) => Promise.resolve(guild.handOver(player, input)),
      leave: (player, input) => Promise.resolve(guild.leave(player, input)),
      disband: (player, input) => Promise.resolve(guild.disband(player, input)),
    },
  };
}
