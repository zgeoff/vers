import type { Device, PlayStore } from '@vers/device';

interface Options {
  avatarID: string;
  store: PlayStore;
  current: () => Device | undefined;
  time: () => number;
}

export function trackVisibility(options: Options) {
  // Each preview document has its own visit, avatar and memory store.
  let visible = true;
  let attached = true;
  let pending = Promise.resolve();
  const signals: Array<{ show: boolean; at: number }> = [];

  const write = async (show: boolean, at: number) => {
    const writer = options.current();

    if (!writer) {
      return false;
    }

    while (writer === options.current()) {
      const row = await options.store.readAvatar(options.avatarID);

      if (!row) {
        return true;
      }

      const point = { ...row.identity, lastLinkID: row.play.lastLinkID };

      const answer = show
        ? await writer.writeReturn(point, at)
        : await writer.writeAbsence(point, at);

      if (answer.kind === 'saved') {
        return true;
      }

      if (answer.kind !== 'moved') {
        return false;
      }

      const latest = await options.store.readAvatar(options.avatarID);

      if (latest?.play.lastLinkID === point.lastLinkID) {
        return true;
      }
    }

    return false;
  };

  const drain = async () => {
    while (signals.length > 0 && options.current()) {
      const next = signals.at(0);

      if (!next || !(await write(next.show, next.at))) {
        break;
      }

      signals.shift();
    }
  };

  const run = async (previous: Promise<void>) => {
    await previous;

    try {
      await drain();
    } catch {
      // Keep the first unsaved transition for the next signal or flush.
    }
  };

  const report = () => {
    const show = attached && document.visibilityState === 'visible';

    if (show === visible) {
      return;
    }

    visible = show;

    const at = options.time();

    signals.push({ show, at });

    pending = run(pending);
  };

  document.addEventListener('visibilitychange', report);

  window.addEventListener('pagehide', () => {
    attached = false;

    report();
  });

  window.addEventListener('pageshow', () => {
    attached = true;

    report();
  });

  report();

  return {
    async flush() {
      pending = run(pending);

      await pending;

      if (signals.length > 0 && options.current()) {
        throw new Error('Cannot save visibility');
      }
    },
    resume() {
      if (signals.length === 0) {
        visible = true;
      }

      report();
    },
  };
}
