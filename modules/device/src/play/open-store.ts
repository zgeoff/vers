import type { DeviceStatus, PlayPorts, Run } from '../types';

interface OpenStoreParts {
  readonly faults: PlayPorts['faults'];
  readonly current: (run: Run) => boolean;
  readonly publish: (run: Run, doing: DeviceStatus['doing']) => void;
  readonly wait: (delayMs: number) => Promise<void>;
}

// A full disk may have room again, so this says why play stopped, and tries until the store opens.
export async function openStore(run: Run, parts: OpenStoreParts) {
  const first = await run.writer.store.open();

  let opened = first.kind;
  let retryMs = 1000;

  if (opened === 'cannot-save') {
    parts.faults.recordFault({ kind: 'cannot-save', cause: first });
  }

  while (opened === 'cannot-save' && parts.current(run)) {
    parts.publish(run, { kind: 'stopped', reason: 'cannot-save' });

    await parts.wait(retryMs);

    if (!parts.current(run)) {
      break;
    }

    const next = await run.writer.store.open();

    opened = next.kind;
    retryMs = Math.min(60_000, retryMs * 2);
  }

  return opened;
}
