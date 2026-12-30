import { openLink } from '@vers/caller';
import type { RunningService } from '@vers/caller';
import type { SentChainsAnswer, SentProof } from '@vers/replay-contract';
import type { FightThread, ReplayParts } from './types';

export async function startReplay(parts: ReplayParts): Promise<RunningService> {
  const active = new Set<() => Promise<void>>();

  let closed = false;

  const run = async <T extends SentProof | SentChainsAnswer>(
    play: (thread: FightThread) => Promise<T>,
    stopped: (reason: 'crashed' | 'deadline') => T,
  ): Promise<T | { kind: 'busy' }> => {
    if (closed || active.size >= parts.threads) {
      return { kind: 'busy' };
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

  const running = await openLink(parts.link, {
    playChains: (file, chains) =>
      run<SentChainsAnswer>(
        (thread) => thread.playChains(file, chains),
        () => ({ kind: 'stopped' }),
      ),
    play: (fight) =>
      run<SentProof>(
        (thread) => thread.play(fight),
        (reason) => ({ kind: 'stopped', reason }),
      ),
  });

  return {
    ...running,
    stop: async () => {
      closed = true;

      await Promise.all([running.stop(), ...Array.from(active, (end) => end())]);
    },
  };
}
