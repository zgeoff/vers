import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Spinner, Text } from '@vers/design-system';
import { contract } from '@vers/guild-contract';
import { css } from '@vers/styled-system/css';
import { match } from 'ts-pattern';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { GUILD_KEY } from './constants';
import { formatAnswer } from './format-answer';
import { GuildLists } from './guild-lists';
import type { GuildAnswerKind, GuildAsk } from './types';

const status = css({
  backgroundColor: 'bg.panel',
  padding: '2',
  position: 'sticky',
  top: '0',
  zIndex: '[1]',
});

export function GuildPage() {
  const queryClient = useQueryClient();
  const isConnected = useScreen().connected;
  const guild = useFeature('guild', contract);
  const accountID = useSavedAvatar().data?.identity.accountID;

  // it outlives the lists, which go with the connection
  const press = useMutation({
    networkMode: 'always',
    throwOnError: true,
    onSettled: () => queryClient.invalidateQueries({ queryKey: GUILD_KEY }),
    mutationFn: async (asked: GuildAsk): Promise<string> => {
      const answer = await match(asked)
        .returnType<Promise<{ readonly kind: GuildAnswerKind }>>()
        .with({ kind: 'create' }, (ask) => guild.create({ name: ask.name }))
        .with({ kind: 'invite' }, (ask) => guild.invite({ guildID: ask.guildID, name: ask.name }))
        .with({ kind: 'accept' }, (ask) => guild.accept({ guildID: ask.guildID }))
        .with({ kind: 'decline' }, (ask) => guild.decline({ guildID: ask.guildID }))
        .with({ kind: 'hand-over' }, (ask) =>
          guild.handOver({ guildID: ask.guildID, avatarID: ask.avatarID }),
        )
        .with({ kind: 'leave' }, (ask) => guild.leave({ guildID: ask.guildID }))
        .with({ kind: 'disband' }, (ask) => guild.disband({ guildID: ask.guildID }))
        .exhaustive();

      return formatAnswer(asked, answer.kind);
    },
  });

  const message = press.isPending ? 'Asking the guild…' : press.data;

  return (
    <>
      {message !== undefined && (
        <div className={status}>
          <output>{message}</output>
        </div>
      )}
      {!isConnected && <Text>Guilds need a connection. They open again once you are online.</Text>}
      {isConnected && accountID === undefined && <Spinner />}
      {isConnected && accountID !== undefined && (
        <GuildLists
          accountID={accountID}
          guild={guild}
          onAsk={(ask) => {
            // the button stays enabled, so it keeps the focus
            if (press.isPending) {
              return false;
            }

            press.mutate(ask);

            return true;
          }}
        />
      )}
    </>
  );
}
