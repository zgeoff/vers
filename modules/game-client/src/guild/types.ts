import type { contract } from '@vers/guild-contract';
import type { useFeature } from '../feature-host/use-feature';

export type GuildClient = ReturnType<typeof useFeature<typeof contract>>;

export type GuildRead = Exclude<Awaited<ReturnType<GuildClient['readGuild']>>, { kind: 'unknown' }>;

export type GuildAnswerKind = Awaited<
  ReturnType<GuildClient[Exclude<keyof GuildClient, 'readGuild'>]>
>['kind'];

export interface ShownMember {
  readonly avatarID: string;

  // null once the avatar is deleted
  readonly name: string | null;
  readonly isLeader: boolean;
}

export interface ShownGuild {
  readonly guildID: string;
  readonly name: string;
  readonly members: ReadonlyArray<ShownMember>;

  // the names of those who haven't answered yet
  readonly invited: ReadonlyArray<string>;
}

export interface ShownInvitation {
  readonly guildID: string;
  readonly name: string;
  readonly leaderName: string | null;
}

export interface GuildView {
  readonly guild: ShownGuild | null;
  readonly invitations: ReadonlyArray<ShownInvitation>;
}

// One thing that the player asked for. `name` is the avatar's when it asks for something about one,
// and the guild's otherwise
export type GuildAsk =
  | { readonly kind: 'create'; readonly name: string }
  | {
      readonly kind: 'accept' | 'decline' | 'disband' | 'invite' | 'leave';
      readonly guildID: string;
      readonly name: string;
    }
  | {
      readonly kind: 'hand-over';
      readonly guildID: string;
      readonly avatarID: string;
      readonly name: string;
    };
