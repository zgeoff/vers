import { useQuery } from '@tanstack/react-query';
import { Button, Dialog, Heading, Spinner, Text } from '@vers/design-system';
import { guildNameSchema } from '@vers/guild-contract';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useGameParts } from '../device/use-game-parts';
import { useScreen } from '../feature-host/use-feature';
import { ItemEntry, ItemList } from '../items';
import { GUILD_KEY } from './constants';
import { NameForm } from './name-form';
import { readGuildView } from './read-guild-view';
import type { GuildAsk, GuildClient, ShownGuild, ShownInvitation } from './types';

// false when an earlier ask still waits, and this one isn't sent
type OnAsk = (ask: GuildAsk) => boolean;

interface GuildListsProps {
  readonly accountID: string;
  readonly guild: GuildClient;
  readonly onAsk: OnAsk;
}

// other players join, leave and invite while the page is open
const REFRESH_MS = 10_000;

export function GuildLists(props: Readonly<GuildListsProps>) {
  const server = useGameParts().device.server;
  const avatarID = useScreen().avatarID;

  const view = useQuery({
    queryKey: [...GUILD_KEY, avatarID],
    networkMode: 'always',
    retry: false,
    throwOnError: true,
    refetchInterval: REFRESH_MS,
    queryFn: () => readGuildView({ accountID: props.accountID, guild: props.guild, server }),
  });

  if (view.data === null) {
    return <output>The guilds could not be reached. They load again by themselves.</output>;
  }

  if (!view.data) {
    return <Spinner />;
  }

  const own = view.data.guild;

  return (
    <>
      <Invitations
        invitations={view.data.invitations}
        isInGuild={own !== null}
        onAsk={props.onAsk}
      />
      {own ? (
        <OwnGuild avatarID={avatarID} guild={own} key={own.guildID} onAsk={props.onAsk} />
      ) : (
        <GuildSection title="Create a guild">
          <NameForm
            button="Create guild"
            error="Use 3 to 24 letters and spaces, with one space between words"
            isName={(name) => guildNameSchema.safeParse(name).success}
            label="Guild name"
            onName={(name) => props.onAsk({ kind: 'create', name })}
          />
        </GuildSection>
      )}
    </>
  );
}

interface InvitationsProps {
  readonly invitations: ReadonlyArray<ShownInvitation>;
  readonly isInGuild: boolean;
  readonly onAsk: OnAsk;
}

function Invitations(props: Readonly<InvitationsProps>) {
  if (props.invitations.length === 0) {
    return null;
  }

  return (
    <GuildSection title="Invitations">
      {props.isInGuild && <Text>Leave your guild before you accept one.</Text>}
      <ItemList
        items={props.invitations.map((invitation) => ({ id: invitation.guildID, invitation }))}
        renderItem={(entry) => {
          const guildID = entry.id;
          const name = entry.invitation.name;
          const leader = formatName(entry.invitation.leaderName);

          return (
            <ItemEntry item={{ name, lines: [{ id: 'leader', text: `Led by ${leader}` }] }}>
              {!props.isInGuild && (
                <Button
                  aria-label={`Accept ${name}`}
                  onClick={() => {
                    props.onAsk({ kind: 'accept', guildID, name });
                  }}
                  type="button"
                >
                  Accept
                </Button>
              )}
              <Button
                aria-label={`Decline ${name}`}
                onClick={() => {
                  props.onAsk({ kind: 'decline', guildID, name });
                }}
                type="button"
              >
                Decline
              </Button>
            </ItemEntry>
          );
        }}
      />
    </GuildSection>
  );
}

interface GuildSectionProps {
  readonly children: ReactNode;
  readonly title: string;
}

const section = css({ display: 'flex', flexDirection: 'column', gap: '2' });

function GuildSection(props: Readonly<GuildSectionProps>) {
  return (
    <section aria-label={props.title} className={section}>
      <Heading level={4}>{props.title}</Heading>
      {props.children}
    </section>
  );
}

function formatName(name: string | null): string {
  return name ?? 'Deleted avatar';
}

interface OwnGuildProps {
  readonly avatarID: string;
  readonly guild: ShownGuild;
  readonly onAsk: OnAsk;
}

const actions = css({ display: 'flex', gap: '2' });

function OwnGuild(props: Readonly<OwnGuildProps>) {
  const [isDisbanding, setIsDisbanding] = useState(false);
  const guildID = props.guild.guildID;
  const invited = props.guild.invited;
  const members = props.guild.members;
  const name = props.guild.name;
  const isLeader = members.some((member) => member.isLeader && member.avatarID === props.avatarID);

  return (
    <>
      <GuildSection title={name}>
        <ItemList
          items={members.map((member) => ({ id: member.avatarID, member }))}
          renderItem={(entry) => {
            const isYou = entry.id === props.avatarID;
            const memberName = entry.member.name;

            const lines = [
              ...(entry.member.isLeader ? [{ id: 'leader', text: 'Leader' }] : []),
              ...(isYou ? [{ id: 'you', text: 'You' }] : []),
            ];

            return (
              <ItemEntry item={{ name: formatName(memberName), lines }}>
                {isLeader && !isYou && memberName !== null && (
                  <Button
                    aria-label={`Make ${memberName} the leader`}
                    onClick={() => {
                      props.onAsk({
                        kind: 'hand-over',
                        guildID,
                        avatarID: entry.id,
                        name: memberName,
                      });
                    }}
                    type="button"
                  >
                    Make leader
                  </Button>
                )}
              </ItemEntry>
            );
          }}
        />
        {invited.length > 0 && <Text>{`Invited: ${invited.join(', ')}`}</Text>}
      </GuildSection>
      {isLeader && (
        <GuildSection title="Invite an avatar">
          <NameForm
            button="Invite"
            error="An avatar's name has 3 to 16 letters"
            isName={(entered) => /^[A-Za-z]{3,16}$/u.test(entered)}
            label="Avatar name"
            onName={(entered) => props.onAsk({ kind: 'invite', guildID, name: entered })}
          />
        </GuildSection>
      )}
      {isLeader && members.length > 1 && (
        <Text>To leave, make another member the leader first.</Text>
      )}
      <div className={actions}>
        {isLeader ? (
          <Button
            onClick={() => {
              setIsDisbanding(true);
            }}
            type="button"
          >
            Disband guild
          </Button>
        ) : (
          <Button
            onClick={() => {
              props.onAsk({ kind: 'leave', guildID, name });
            }}
            type="button"
          >
            Leave guild
          </Button>
        )}
      </div>
      <Dialog
        closeLabel="Keep it"
        onOpenChange={setIsDisbanding}
        open={isDisbanding}
        title={`Disband ${name}?`}
      >
        <Text>The guild ends for every member, and nobody can bring it back.</Text>
        <Button
          onClick={() => {
            const isSent = props.onAsk({ kind: 'disband', guildID, name });

            setIsDisbanding(!isSent);
          }}
          type="button"
        >
          Disband
        </Button>
      </Dialog>
    </>
  );
}
