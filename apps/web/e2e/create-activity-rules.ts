import { isRules } from '@vers/device';
import type { GameClient, LoadedRules, PlayStore, RulesFiles } from '@vers/device';
import { z } from 'zod';
import { checkRules } from '../src/fight/check-rules';
import type { FightFrame } from '../src/fight/types';

type ReleasedRules = Extract<LoadedRules, { kind: 'loaded' }>['rules'];

export async function readClose(store: PlayStore, id: string, frame: FightFrame) {
  // Take both memory snapshots in the change callback before delivery can remove the link.
  const [row, links] = await Promise.all([store.readAvatar(id), store.readUnsent(id)]);

  const close = row?.summary.closes.at(-1);
  const link = links.find((item) => item.kind === 'entry' && item.entry.id === close?.entryID);

  if (
    !close ||
    link?.kind !== 'entry' ||
    link.entry.kind !== 'close-stage' ||
    link.entry.historyID !== close.historyID ||
    link.entry.avatarID !== id
  ) {
    return null;
  }

  return { entry: link.entry, frame, close };
}

export function createActivityRules(
  game: GameClient,
  onClose: (frame: FightFrame) => void,
): RulesFiles {
  const files = new Map<number, ReleasedRules>();

  const rulesFiles: RulesFiles = {
    async prepare(version) {
      if (files.has(version.number)) {
        return { kind: 'ready' };
      }

      const file = await game.readRulesFile({ fileHash: version.fileHash });

      if (file.kind !== 'answered') {
        return { kind: 'not-available' };
      }

      const bytes = new TextEncoder().encode(file.value.source);

      await checkRules(bytes, version.fileHash);

      const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));

      try {
        const rules: unknown = await import(url);

        if (!isRules(rules)) {
          throw new Error('Invalid release');
        }

        files.set(version.number, {
          ...rules,
          applyEntry(input, core, draft) {
            const result = rules.applyEntry(input, core, draft);

            if (result.kind !== 'refused' && draft.kind === 'close-stage' && input.stage) {
              const snapshot = input.stage.readSnapshot();
              const outcome = input.stage.readOutcome();

              if (outcome.end !== 'running') {
                onClose({
                  ...snapshot,
                  life: (snapshot.fighters[0]?.lifeMilli ?? 0) / 1000,
                  end: outcome.end,
                  cause: outcome.cause,
                });
              }
            }

            return result;
          },
        });

        return { kind: 'ready' };
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    load(number) {
      const rules = files.get(number);
      const result: LoadedRules = rules ? { kind: 'loaded', rules } : { kind: 'not-here' };

      return Promise.resolve(result);
    },
  };

  return rulesFiles;
}

interface Opened {
  entryID: string;
  stageID?: string | undefined;
}

export function checkClose(
  saved: NonNullable<Awaited<ReturnType<typeof readClose>>>,
  opened: Opened,
) {
  if (saved.entry.previousID !== opened.entryID || opened.stageID === undefined) {
    throw new Error('Missing saved close');
  }

  z.object({
    stageID: z.literal(opened.stageID),
    atMs: z.literal(saved.frame.atMs),
    end: z.literal('ended'),
  }).parse(saved.entry.body);
}
