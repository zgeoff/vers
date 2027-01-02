import type { OnlineDeps } from '@vers/feature';
import type { AvatarID } from '@vers/ledger-contract';
import { listGuilds } from './list-guilds';
import type { Player, Row } from './types';

// a new invitation takes the place of the oldest, so avatars that never answer block nobody
const MOST_INVITED = 20;

interface CreateInput {
  readonly name: string;
}

interface Target {
  readonly guildID: string;
}

interface InviteInput extends Target {
  readonly name: string;
}

// Each call checks a guild and changes it with no wait between, so no other call can come there.
export function createGuildCalls(deps: OnlineDeps) {
  const create = (player: Player, input: CreateInput) => {
    const avatarID = player.avatarID;

    if (readGuild(player).guild) {
      return { kind: 'in-a-guild' as const };
    }

    player.shared.update(`${avatarID}/${deps.clock.now()}`, () => ({
      name: input.name,
      leaderID: avatarID,
      memberIDs: [avatarID],
      invitedIDs: [],
    }));

    return { kind: 'done' as const };
  };

  const invite = async (player: Player, input: InviteInput) => {
    const found = await deps.readAvatarID(input.name);

    if (found.kind === 'unknown') {
      return found;
    }

    // read after the wait, because the lead can change meanwhile
    const guild = player.shared.read(input.guildID);

    if (guild?.leaderID !== player.avatarID) {
      return { kind: 'not-leader' as const };
    }

    if (found.kind === 'not-found') {
      return { kind: 'no-such-avatar' as const };
    }

    const avatarID = found.avatarID;

    if (guild.memberIDs.includes(avatarID)) {
      return { kind: 'already-in' as const };
    }

    const invitedIDs = [...removeID(guild.invitedIDs, avatarID), avatarID].slice(-MOST_INVITED);

    player.shared.update(input.guildID, () => ({ ...guild, invitedIDs }));

    return { kind: 'done' as const };
  };

  return { readGuild, create, invite, accept, decline, handOver, leave, disband };
}

// how many invitations one avatar sees at once
const MOST_SHOWN = 20;

function readGuild(player: Player) {
  const guilds = listGuilds(player.shared);

  return {
    guild: guilds.find((guild) => guild.memberIDs.includes(player.avatarID)) ?? null,
    invitations: guilds
      .filter((guild) => guild.invitedIDs.includes(player.avatarID))
      .slice(0, MOST_SHOWN)
      .map((guild) => ({ guildID: guild.guildID, name: guild.name, leaderID: guild.leaderID })),
  };
}

function removeID(avatarIDs: Row['memberIDs'], avatarID: AvatarID) {
  return avatarIDs.filter((id) => id !== avatarID);
}

const MOST_MEMBERS = 20;

function accept(player: Player, input: Target) {
  const avatarID = player.avatarID;
  const own = readGuild(player).guild;

  // the answer to an earlier try was lost
  if (own?.guildID === input.guildID) {
    return { kind: 'done' as const };
  }

  if (own) {
    return { kind: 'in-a-guild' as const };
  }

  const guild = player.shared.read(input.guildID);

  if (!guild?.invitedIDs.includes(avatarID)) {
    return { kind: 'gone' as const };
  }

  if (guild.memberIDs.length >= MOST_MEMBERS) {
    return { kind: 'full' as const };
  }

  player.shared.update(input.guildID, () => ({
    ...guild,
    memberIDs: [...guild.memberIDs, avatarID],
    invitedIDs: removeID(guild.invitedIDs, avatarID),
  }));

  return { kind: 'done' as const };
}

function decline(player: Player, input: Target) {
  player.shared.update(
    input.guildID,
    (guild) => guild && { ...guild, invitedIDs: removeID(guild.invitedIDs, player.avatarID) },
  );

  return { kind: 'done' as const };
}

interface HandOverInput extends Target {
  readonly avatarID: AvatarID;
}

function handOver(player: Player, input: HandOverInput) {
  const guild = player.shared.read(input.guildID);

  // the answer to an earlier try was lost
  if (guild?.leaderID === input.avatarID && guild.memberIDs.includes(player.avatarID)) {
    return { kind: 'done' as const };
  }

  if (guild?.leaderID !== player.avatarID) {
    return { kind: 'not-leader' as const };
  }

  if (!guild.memberIDs.includes(input.avatarID)) {
    return { kind: 'not-member' as const };
  }

  player.shared.update(input.guildID, () => ({ ...guild, leaderID: input.avatarID }));

  return { kind: 'done' as const };
}

function leave(player: Player, input: Target) {
  const avatarID = player.avatarID;

  if (player.shared.read(input.guildID)?.leaderID === avatarID) {
    return { kind: 'leads' as const };
  }

  player.shared.update(
    input.guildID,
    (guild) => guild && { ...guild, memberIDs: removeID(guild.memberIDs, avatarID) },
  );

  return { kind: 'done' as const };
}

function disband(player: Player, input: Target) {
  const guild = player.shared.read(input.guildID);

  if (guild && guild.leaderID !== player.avatarID) {
    return { kind: 'not-leader' as const };
  }

  player.shared.update(input.guildID, () => null);

  return { kind: 'done' as const };
}
