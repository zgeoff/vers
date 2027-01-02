import { submitWithYes } from '@vers/feature';
import type { CallingAvatar, FeatureDeps, PayAnswer } from '@vers/feature';
import type { Ask, AvatarID, Consent, Count, LedgerAnswer, Party } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import { QUESTS } from './constants';
import type { HandInTask, Quest, QuestRow } from './types';

type Player = CallingAvatar<QuestRow>;

interface QuestInput {
  readonly questID: string;
}

interface HandInInput extends QuestInput {
  readonly yes: Consent | null;
}

interface Refused {
  readonly kind: 'no-such-quest' | 'not-finished' | 'not-taken';
}

export function createQuestCalls(deps: FeatureDeps) {
  const ledger = deps.ledger;

  return {
    // A hand-in can go through with its row left unpaid, when the service stops between the two. The
    // player has lost the goods by then, so the list settles the row.
    listQuests: async (player: Player) => {
      const taken = QUESTS.filter(
        (quest) =>
          quest.task.kind === 'hand-in' && player.rows.read(quest.questID)?.isPaid === false,
      );

      await Promise.all(
        taken.map(async (quest) => {
          const completion = await player.readCompletion(buildHandInKey(player.avatarID, quest));

          if (completion.kind === 'completed') {
            keepPaid(player, quest, completion.receipt);
          }
        }),
      );

      return {
        quests: QUESTS.map((quest) => buildShownQuest(quest, player.rows.read(quest.questID))),
      };
    },

    // The mark comes first, so a quest that reads as taken always has it. A second try gets the
    // ledger's first answer again, and the device then asks for news that the first may have missed.
    take: async (
      player: Player,
      input: QuestInput,
    ): Promise<LedgerAnswer | { kind: 'no-such-quest' | 'taken' }> => {
      const quest = findQuest(input.questID);

      if (!quest) {
        return { kind: 'no-such-quest' };
      }

      const mark = quest.task.kind === 'hand-in' ? quest.task.mark : null;

      const answer =
        mark === null
          ? ({ kind: 'taken' } as const)
          : await ledger.submit({
              key: `${quest.questID}:${player.avatarID}:take`,
              consents: [],
              moves: [buildGift(player.avatarID, `took ${quest.questID}`, mark, 1)],
            });

      if (answer.kind === 'done' || answer.kind === 'taken') {
        player.rows.update(
          quest.questID,
          (row) => row ?? { takenAtMs: deps.clock.now(), kills: 0, isPaid: false },
        );
      }

      return answer;
    },

    claim: async (player: Player, input: QuestInput): Promise<LedgerAnswer | Refused> => {
      const quest = findQuest(input.questID);

      if (quest?.task.kind !== 'kills') {
        return { kind: 'no-such-quest' };
      }

      const row = player.rows.read(quest.questID);

      if (!row) {
        return { kind: 'not-taken' };
      }

      if (row.kills < quest.task.amount) {
        return { kind: 'not-finished' };
      }

      const answer = await ledger.submit({
        key: `${quest.questID}:${player.avatarID}:claim`,
        consents: [],
        moves: [buildPay(player.avatarID, quest)],
      });

      return keepPaid(player, quest, answer);
    },

    handIn: async (player: Player, input: HandInInput): Promise<PayAnswer | Refused> => {
      const quest = findQuest(input.questID);

      if (quest?.task.kind !== 'hand-in') {
        return { kind: 'no-such-quest' };
      }

      if (!player.rows.read(quest.questID)) {
        return { kind: 'not-taken' };
      }

      const ask = buildHandIn(player.avatarID, quest, quest.task);

      if (input.yes !== null) {
        const paid = await submitWithYes(ledger, ask, input.yes);

        return keepPaid(player, quest, paid);
      }

      // a hand-in that went through before answers again, when the goods are long gone
      const answer = await ledger.submit({ ...ask, consents: [] });

      if (answer.kind !== 'refused' || answer.why !== 'no-consent') {
        return keepPaid(player, quest, answer);
      }

      const account = await player.goods.readAccount();

      const counts = new Map(account.counts.map((count) => [count.name, count.amount]));

      return listHandedIn(quest.task).every((need) => (counts.get(need.name) ?? 0) >= need.amount)
        ? { kind: 'needs-yes', ask }
        : { kind: 'not-finished' };
    },
  };
}

function buildHandInKey(avatarID: AvatarID, quest: Quest) {
  return `${quest.questID}:${avatarID}:hand-in`;
}

function keepPaid<Answer extends PayAnswer>(player: Player, quest: Quest, answer: Answer) {
  if (answer.kind === 'done') {
    player.rows.update(quest.questID, (row) => row && { ...row, isPaid: true });
  }

  return answer;
}

function buildShownQuest(quest: Quest, row: QuestRow | null) {
  const task = match(quest.task)
    .with({ kind: 'kills' }, (kills) => ({
      kind: kills.kind,
      amount: kills.amount,
      kills: Math.min(row?.kills ?? 0, kills.amount),
    }))
    .with({ kind: 'hand-in' }, (handIn) => handIn)
    .exhaustive();

  return {
    questID: quest.questID,
    title: quest.title,
    gold: quest.gold,
    state: pickState(row),
    task,
  };
}

function pickState(row: QuestRow | null): 'open' | 'paid' | 'taken' {
  if (!row) {
    return 'open';
  }

  return row.isPaid ? 'paid' : 'taken';
}

function findQuest(questID: string): Quest | undefined {
  return QUESTS.find((quest) => quest.questID === questID);
}

function buildGift(avatarID: AvatarID, reason: string, name: string, amount: number) {
  return {
    kind: 'give' as const,
    from: { kind: 'faucet' as const, reason },
    to: { kind: 'avatar' as const, avatarID },
    goods: { items: [], counts: [{ name, amount }] },
  };
}

function buildPay(avatarID: AvatarID, quest: Quest) {
  return buildGift(avatarID, `paid ${quest.questID}`, 'gold', quest.gold);
}

function buildHandIn(avatarID: AvatarID, quest: Quest, task: HandInTask): Ask {
  const player: Party = { kind: 'avatar', avatarID };

  return {
    key: buildHandInKey(avatarID, quest),
    moves: [
      { kind: 'burn', from: player, goods: { items: [], counts: listHandedIn(task) } },
      buildPay(avatarID, quest),
    ],
  };
}

function listHandedIn(task: HandInTask): Array<Count> {
  const goods = { name: task.name, amount: task.amount };

  return task.mark === null ? [goods] : [goods, { name: task.mark, amount: 1 }];
}
