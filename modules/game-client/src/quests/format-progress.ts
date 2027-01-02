import type { Count } from '@vers/ledger-contract';
import { pickTitle } from '../live/items/pick-title';
import type { ContentWords } from '../live/items/types';
import type { ShownQuest } from './types';

interface ProgressOptions {
  readonly quest: ShownQuest;
  readonly counts: ReadonlyArray<Pick<Count, 'amount' | 'name'>>;

  // what this device names when it starts a fight, so that a drop can wait for it
  readonly marks: ReadonlyArray<string>;
  readonly titles: ContentWords['titles'];
}

// how far a quest is, one line for each thing that the player can watch
export function formatProgress(options: ProgressOptions): ReadonlyArray<string> {
  const task = options.quest.task;

  if (options.quest.state !== 'taken') {
    return [];
  }

  if (task.kind === 'kills') {
    return [`${task.kills} of ${task.amount} killed since you took it`];
  }

  const title = pickTitle(options.titles, 'counted', task.name);
  const held = options.counts.find((count) => count.name === task.name)?.amount ?? 0;
  const line = `${title}: ${Math.min(held, task.amount)} of ${task.amount}`;

  if (task.mark === null || held >= task.amount) {
    return [line];
  }

  return options.marks.includes(task.mark)
    ? [line, 'The hunt is on. Each new fight can drop it.']
    : [line, "The hunt hasn't begun. It waits for news from the game."];
}
