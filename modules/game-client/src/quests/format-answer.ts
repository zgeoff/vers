import { match } from 'ts-pattern';
import type { QuestAnswer, ShownQuest } from './types';

// what the page says after the player pressed a quest's button, with what they can do about it
export function formatAnswer(quest: ShownQuest, answer: QuestAnswer): string {
  const title = quest.title;
  const isTaking = quest.state === 'open';

  return match(answer)
    .with({ kind: 'done' }, { kind: 'taken' }, () =>
      isTaking ? `You took “${title}”.` : `You finished “${title}” and got ${quest.gold} gold.`,
    )
    .with({ kind: 'cancelled' }, () => 'You handed in nothing.')
    .with({ kind: 'no-such-quest' }, () => `“${title}” is gone. Load the page again.`)
    .with({ kind: 'not-taken' }, () => `Take “${title}” first.`)
    .with({ kind: 'not-finished' }, () =>
      quest.task.kind === 'kills'
        ? `“${title}” isn't finished yet. A fight counts once the game has paid it.`
        : `You don't have what “${title}” asks for yet. A drop counts once the game has paid it.`,
    )
    .with({ kind: 'unknown' }, () =>
      isTaking
        ? `No answer came. While “${title}” still has its Take button, you don't have it, so press it again.`
        : `No answer came. “${title}” is paid once it shows Done. Until then, press its button again. It can't pay twice.`,
    )
    .with(
      { kind: 'refused', why: 'over-daily-limit' },
      () => `The quests have given all they can today. Try “${title}” again after midnight UTC.`,
    )
    .with(
      { kind: 'refused', why: 'too-much' },
      () => `You can't hold what “${title}” gives. Spend some gold, then try again.`,
    )
    .with(
      { kind: 'refused' },
      (refused) => `The game refused “${title}” (${refused.why}). Nothing moved. Try again.`,
    )
    .with(
      { kind: 'in-use' },
      () => `“${title}” can't be paid while the goods are in use. Try again in a moment.`,
    )
    .exhaustive();
}
