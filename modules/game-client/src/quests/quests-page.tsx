import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Button, Spinner, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { contract } from '@vers/quests-contract';
import { css } from '@vers/styled-system/css';
import { P, match } from 'ts-pattern';
import { useContent } from '../device/reads/use-content';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { ItemEntry, ItemList } from '../items';
import { CountList } from '../live/items/count-list';
import type { Goods } from '../live/items/types';
import { useGoods } from '../live/items/use-goods';
import { formatAnswer } from './format-answer';
import { formatProgress } from './format-progress';
import type { QuestAnswer, ShownQuest } from './types';

const status = css({
  backgroundColor: 'bg.panel',
  padding: '2',
  position: 'sticky',
  top: '0',
  zIndex: '[1]',
});

export function QuestsPage() {
  const screen = useScreen();
  const quests = useFeature('quests', contract);
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  // it outlives the list, which goes with the connection
  const press = useMutation({
    networkMode: 'always',
    throwOnError: true,
    mutationFn: async (quest: ShownQuest): Promise<string> => {
      const questID = quest.questID;

      const answer = await match<ShownQuest, Promise<QuestAnswer>>(quest)
        .with({ state: 'open' }, () => quests.take({ questID }))
        .with({ task: { kind: 'kills' } }, () => quests.claim({ questID }))
        .with({ task: { kind: 'hand-in' } }, () =>
          screen.payWithYes((yes) => quests.handIn({ questID, yes })),
        )
        .exhaustive();

      return formatAnswer(quest, answer);
    },
  });

  const message = press.isPending ? `Asking about “${press.variables.title}”…` : press.data;

  return (
    <>
      {message !== undefined && (
        <div className={status}>
          <output>{message}</output>
        </div>
      )}
      {match({ isConnected: screen.connected, avatar, content })
        .with({ isConnected: false }, () => (
          <Text>
            The quests need a connection. They open again once you are online, and your fights still
            count.
          </Text>
        ))
        .with({ avatar: P.nonNullable, content: P.nonNullable }, (open) => (
          <QuestList
            answeredAtMs={press.isPending ? 0 : press.submittedAt}
            avatar={open.avatar}
            content={open.content}
            onPress={(quest) => {
              // the button stays enabled, so it has the focus again once the question closes
              if (!press.isPending) {
                press.mutate(quest);
              }
            }}
            quests={quests}
          />
        ))
        .otherwise(() => (
          <Spinner />
        ))}
    </>
  );
}

interface QuestListProps {
  // when the player pressed the last button that was answered, so the list is read again after it
  readonly answeredAtMs: number;
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
  readonly onPress: (quest: ShownQuest) => void;
  readonly quests: ReturnType<typeof useFeature<typeof contract>>;
}

const ASK_AGAIN_MS = 10_000;

// the game tells no page of a kill that it has counted
const COUNT_AGAIN_MS = 2000;

function QuestList(props: Readonly<QuestListProps>) {
  const screen = useScreen();
  const read = useGoods(props.avatar);
  const goods = read?.goods ?? null;

  const listed = useQuery({
    queryKey: [
      'quests',
      'listQuests',
      screen.avatarID,
      goods?.account.changeNumber,
      props.answeredAtMs,
    ],
    networkMode: 'always',
    placeholderData: keepPreviousData,
    retry: false,
    throwOnError: true,
    refetchInterval: (asked) => {
      const quests = asked.state.data;

      if (!quests) {
        return quests === null ? ASK_AGAIN_MS : false;
      }

      return quests.some((quest) => isCounting(quest)) ? COUNT_AGAIN_MS : false;
    },
    queryFn: async () => {
      const answer = await props.quests.listQuests({});

      return 'quests' in answer ? answer.quests : null;
    },
  });

  if (listed.data === null) {
    return <output>The quests could not be reached. They load again by themselves.</output>;
  }

  if (!listed.data) {
    return <Spinner />;
  }

  return (
    <>
      {goods && (
        <CountList
          goods={goods}
          titles={props.content.titles.filter((title) => title.name === 'gold')}
        />
      )}
      <ItemList
        items={listed.data.map((quest) => ({ id: quest.questID, quest }))}
        renderItem={(entry) => {
          const quest = entry.quest;
          const counts = goods?.account.counts ?? [];

          const lines = formatProgress({
            quest,
            counts,
            marks: props.avatar.sent.marks,
            titles: props.content.titles,
          });

          const button = formatButton(quest);

          return (
            <ItemEntry
              item={{ name: quest.title, lines: lines.map((text) => ({ id: text, text })) }}
              mark={quest.state === 'paid' ? 'Done' : null}
            >
              <Text>{`${quest.gold} gold`}</Text>
              {button !== null && (
                <Button
                  aria-label={`${button}: ${quest.title}`}
                  disabled={isCounting(quest) || isShort(quest, counts)}
                  onClick={() => {
                    props.onPress(quest);
                  }}
                  type="button"
                >
                  {button}
                </Button>
              )}
            </ItemEntry>
          );
        }}
      />
    </>
  );
}

function isCounting(quest: ShownQuest) {
  const task = quest.task;

  return quest.state === 'taken' && task.kind === 'kills' && task.kills < task.amount;
}

function formatButton(quest: ShownQuest) {
  return match(quest)
    .with({ state: 'paid' }, () => null)
    .with({ state: 'open' }, () => 'Take')
    .with({ task: { kind: 'kills' } }, () => 'Claim')
    .with({ task: { kind: 'hand-in' } }, () => 'Hand in')
    .exhaustive();
}

// whether the player still lacks what the quest asks them to hand in
function isShort(quest: ShownQuest, counts: Goods['account']['counts']) {
  const task = quest.task;

  if (quest.state !== 'taken' || task.kind !== 'hand-in') {
    return false;
  }

  const held = counts.find((count) => count.name === task.name)?.amount ?? 0;

  return held < task.amount;
}
