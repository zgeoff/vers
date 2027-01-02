import { parseBuildRecord } from '../../avatar/parse-build-record';
import { parseRecordKey } from '../../avatar/parse-record-key';
import { runChain } from '../../run-chain';
import type { FileResults, Rules } from '../../types';
import { buildChains } from './build-chains';

export function checkPrevious(rules: Rules, previous: Pick<FileResults, 'shape' | 'lastStates'>) {
  if (previous.shape !== rules.createCore().shape) {
    throw new Error('Shape changed within one play format');
  }

  const start = buildChains().find((chain) => chain.name === 'win');

  if (!start) {
    throw new Error('Missing start and close');
  }

  for (const [name, from] of Object.entries(previous.lastStates)) {
    const record = from.puts.find(
      (put) =>
        put.key !== null &&
        typeof put.key === 'object' &&
        'id' in put.key &&
        put.key['id'] === '0_0',
    )?.value;

    const number =
      record !== null &&
      typeof record === 'object' &&
      'starts' in record &&
      typeof record['starts'] === 'number'
        ? record['starts']
        : 0;

    const drafts = start.drafts.map((draft) =>
      draft.kind === 'close-stage'
        ? {
            kind: draft.kind,
            body: { stageID: `0_0:${number}:0`, lastStepID: null, atMs: 7_200_000, end: 'ended' },
          }
        : draft,
    );

    const build = from.puts.find((put) => parseRecordKey(put.key)?.kind === 'build')?.value;
    const filled = Object.keys(parseBuildRecord(build ?? undefined).worn);
    const bare = filled.map((slot) => ({ kind: 'wear', body: { slot, itemID: null } }));
    const ends = rules.readCore(from.core).runBreak ? [{ kind: 'end-run', body: {} }] : [];

    // the slots that the state fills, whatever its own content called them
    const gear = {
      ...start.content.gear,
      slots: filled.map((id) => ({ id, title: id, takes: [id], emptyLines: [] })),
    };

    const played = runChain(rules, {
      ...start,
      from,
      drafts: [...ends, ...bare, ...drafts],
      content: { ...start.content, gear },
    });

    if (played.result.some((entry) => 'refused' in entry)) {
      throw new Error(`Unreadable last state for ${name}`);
    }
  }
}
