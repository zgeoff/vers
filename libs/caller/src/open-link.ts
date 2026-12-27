import type { Link, RunningService } from './types';

interface Closable {
  close: () => void;
}

export async function openLink<Calls>(
  link: Link<Calls>,
  calls: Calls,
  file?: Closable,
): Promise<RunningService> {
  try {
    const listener = await link.open(calls);

    return {
      replaced: new Promise(() => {}),
      stop: async () => {
        try {
          await listener.stop();
        } finally {
          file?.close();
        }
      },
    };
  } catch (error) {
    file?.close();
    throw error;
  }
}
