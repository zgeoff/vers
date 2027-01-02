import type { DeviceLink } from '@vers/device-contract';
import type { GuildClient, GuildRead, GuildView } from './types';

interface GuildViewParts {
  readonly accountID: string;
  readonly guild: GuildClient;
  readonly server: Pick<DeviceLink['server'], 'readNames'>;
}

// The guild with the names that its avatars have now, or null when a server gave no answer. The
// guild knows avatars by their IDs, because a player can rename one.
export async function readGuildView(parts: GuildViewParts): Promise<GuildView | null> {
  const read = await parts.guild.readGuild({});

  if ('kind' in read) {
    return null;
  }

  const avatarIDs = collectAvatarIDs(read);

  if (avatarIDs.length === 0) {
    return buildGuildView(read, new Map());
  }

  const named = await parts.server.readNames({
    accountID: parts.accountID,
    input: { itemIDs: [], avatarIDs, crafts: [] },
  });

  if (named.kind !== 'answered') {
    return null;
  }

  return buildGuildView(
    read,
    new Map(named.value.avatars.map((avatar) => [avatar.avatarID, avatar.name])),
  );
}

function collectAvatarIDs(read: GuildRead): Array<string> {
  return [
    ...new Set([
      ...(read.guild?.memberIDs ?? []),
      ...(read.guild?.invitedIDs ?? []),
      ...read.invitations.map((invitation) => invitation.leaderID),
    ]),
  ];
}

function buildGuildView(read: GuildRead, names: ReadonlyMap<string, string>): GuildView {
  const guild = read.guild;

  return {
    guild: guild && {
      guildID: guild.guildID,
      name: guild.name,
      members: guild.memberIDs.map((avatarID) => ({
        avatarID,
        name: names.get(avatarID) ?? null,
        isLeader: avatarID === guild.leaderID,
      })),
      invited: guild.invitedIDs.flatMap((avatarID) => names.get(avatarID) ?? []),
    },
    invitations: read.invitations.map((invitation) => ({
      guildID: invitation.guildID,
      name: invitation.name,
      leaderName: names.get(invitation.leaderID) ?? null,
    })),
  };
}
