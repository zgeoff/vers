import { openLink } from '@vers/caller';
import type { RunningService } from '@vers/caller';
import type { SentChainsAnswer, SentProof } from '@vers/replay-contract';
import type { Fight, FightThread, ReplayParts } from './types';

export async function startReplay(parts: ReplayParts): Promise<RunningService> {
  const active = new Set<() => Promise<void>>();

  let closed = false;
  let used = 0;

  const runInSlot = async <T>(work: () => Promise<T>): Promise<T | { kind: 'busy' }> => {
    if (closed || used >= parts.threads) {
      return { kind: 'busy' };
    }

    used += 1;

    try {
      return await work();
    } finally {
      used -= 1;
    }
  };

  const run = async <T extends SentProof | SentChainsAnswer>(
    play: (thread: FightThread) => Promise<T>,
    stopped: (reason: 'crashed' | 'deadline') => T,
  ): Promise<T> => {
    if (closed) {
      return stopped('crashed');
    }

    let thread: FightThread;

    try {
      thread = parts.openThread();
    } catch {
      return stopped('crashed');
    }

    const interrupted = Promise.withResolvers<T>();

    const deadline = setTimeout(() => {
      interrupted.resolve(stopped('deadline'));
    }, 15_000);

    let exit: Promise<void> | undefined;

    const terminate = async () => {
      await thread.end();

      active.delete(end);
    };

    const end = (): Promise<void> => {
      clearTimeout(deadline);

      interrupted.resolve(stopped('crashed'));

      exit ??= terminate();

      return exit;
    };

    active.add(end);

    try {
      return await Promise.race([play(thread), interrupted.promise]);
    } catch {
      return stopped('crashed');
    } finally {
      await end();
    }
  };

  const runFight = (fight: Fight) =>
    run<SentProof>(
      (thread) => thread.play(fight),
      (reason) => ({ kind: 'stopped', reason }),
    );

  const proveFight = async (fight: Fight): Promise<SentProof> => {
    const first = await runFight(fight);

    if (first.kind !== 'differs') {
      return first;
    }

    const second = await runFight(fight);

    if (second.kind === 'proved') {
      console.error('Fight differed once, then matched', fight.entry.id, first.differences);
    }

    return second;
  };

  const running = await openLink(parts.link, {
    playChains: (file, chains) =>
      runInSlot(() =>
        run<SentChainsAnswer>(
          (thread) => thread.playChains(file, chains),
          () => ({ kind: 'stopped' }),
        ),
      ),
    play: (fight) => runInSlot(() => proveFight(fight)),
  });

  return {
    ...running,
    stop: async () => {
      closed = true;

      await Promise.all([running.stop(), ...Array.from(active, (end) => end())]);
    },
  };
}
