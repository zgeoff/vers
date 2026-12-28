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

  const write = async (previous: Promise<void>, show: boolean, at: number) => {
    await previous;

    const writer = options.current();

    if (!writer) {
      return;
    }

    while (writer === options.current()) {
      const row = await options.store.readAvatar(options.avatarID);

      if (!row) {
        return;
      }

      const point = { ...row.identity, lastLinkID: row.play.lastLinkID };

      const answer = show
        ? await writer.writeReturn(point, at)
        : await writer.writeAbsence(point, at);

      if (answer.kind === 'saved') {
        return;
      }

      if (answer.kind !== 'moved') {
        throw new Error('Cannot save visibility');
      }

      const latest = await options.store.readAvatar(options.avatarID);

      if (latest?.play.lastLinkID === point.lastLinkID) {
        return;
      }
    }
  };

  const report = () => {
    const show = attached && document.visibilityState === 'visible';

    if (show === visible) {
      return;
    }

    visible = show;

    const at = options.time();

    pending = write(pending, show, at);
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
    flush: () => pending,
    resume() {
      visible = true;

      report();
    },
  };
}
