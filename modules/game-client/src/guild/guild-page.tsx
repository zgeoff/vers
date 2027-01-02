import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Text } from '@vers/design-system';
import { contract } from '@vers/guild-contract';
import { css } from '@vers/styled-system/css';
import { useEffect } from 'react';
import { match } from 'ts-pattern';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { GUILD_KEY } from './constants';
import { formatAnswer } from './format-answer';
import { GuildLists } from './guild-lists';
import type { GuildAnswerKind, GuildAsk, GuildView } from './types';
import { useGuildView } from './use-guild-view';

interface Answered {
  readonly asked: GuildAsk;
  readonly kind: GuildAnswerKind;
}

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
  const view = useGuildView(guild, useSavedAvatar().data?.identity.accountID);

  // it outlives the lists, which go with the connection
  const press = useMutation({
    networkMode: 'always',
    throwOnError: true,
    onSettled: () => queryClient.invalidateQueries({ queryKey: GUILD_KEY }),
    mutationFn: async (asked: GuildAsk): Promise<Answered> => {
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

      return { asked, kind: answer.kind };
    },
  });

  const forget = press.reset;
  const isOld = press.data !== undefined && isOutdated(press.data, view);

  const message =
    press.data && !isOld ? formatAnswer(press.data.asked, press.data.kind) : undefined;

  // a later read can fail, and would show the line again
  useEffect(() => {
    if (isOld) {
      forget();
    }
  }, [forget, isOld]);

  return (
    <>
      {(press.isPending || message !== undefined) && (
        <div className={status}>
          <output>{press.isPending ? 'Asking the guild…' : message}</output>
        </div>
      )}
      {isConnected ? (
        <GuildLists
          onAsk={(ask) => {
            // the button stays enabled, so it keeps the focus
            if (press.isPending) {
              return false;
            }

            press.mutate(ask);

            return true;
          }}
          view={view}
        />
      ) : (
        <Text>Guilds need a connection. They open again once you are online.</Text>
      )}
    </>
  );
}

// an invitation no longer waits once the player joined or declined
function isOutdated(answered: Answered, view: GuildView | null | undefined): boolean {
  const name = answered.asked.name.toLowerCase();

  return (
    answered.asked.kind === 'invite' &&
    answered.kind === 'done' &&
    view?.guild?.invited.every((invited) => invited.toLowerCase() !== name) === true
  );
}
