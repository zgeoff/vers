import type { ReportedAvatar } from '@vers/feature';
import { sumFigures } from '@vers/report';
import type { Report } from '@vers/report';
import { QUESTS } from './constants';
import type { QuestRow } from './types';

// Counts the kills of each fight that the avatar played after it took the quest, and tells other
// features once when the last one that the quest needs is in.
export function countKills(report: Report, avatar: ReportedAvatar<QuestRow, 'quests'>): undefined {
  avatar.rows.updateAll((row, questID) => {
    const task = QUESTS.find((quest) => quest.questID === questID)?.task;

    if (task?.kind !== 'kills' || report.playedAtMs <= row.takenAtMs) {
      return row;
    }

    const kills = row.kills + sumFigures(report, 'fight/kills', task.enemy);

    if (row.kills < task.amount && kills >= task.amount) {
      avatar.sendReport([{ name: 'quests/finished', subject: questID, amount: 1 }]);
    }

    return { ...row, kills };
  });
}
