import { createDevice } from '../create-device';
import { createLoadedRules } from '../play/create-loaded-rules';
import type { DeviceStatus, PlayPorts } from '../types';
import { createRunLoop } from './create-run-loop';
import { createSaveReads } from './create-save-reads';
import { createVisibility } from './create-visibility';
import { createWatch } from './create-watch';
import { readOwned } from './read-owned';
import type { Page } from './types';

export interface DeviceHost {
  // plays until the signal, and goes on after each sign-in
  readonly run: (signal: AbortSignal) => Promise<void>;
  readonly openPage: () => Page;
}

interface Watcher {
  readonly avatarID: string | null;
  readonly page: Page;
  readonly watch: ReturnType<typeof createWatch>;
}

// The device with its pages. Each page gets calls of its own, which take and answer plain data.
export function createDeviceHost(given: Omit<PlayPorts, 'screens'>): DeviceHost {
  const ports = { ...given, rulesFiles: createLoadedRules(given.rulesFiles) };

  const watchers = new Set<Watcher>();
  const wakes = new Set<() => void>();

  const wakeAll = () => {
    for (const wake of wakes) {
      wake();
    }
  };

  let isWriting = false;
  let hasStatus = false;

  const publishStatus = (status: DeviceStatus) => {
    const wasWriting = isWriting;

    hasStatus = true;
    isWriting = !['other-tab-plays', 'signed-out', 'stopped'].includes(status.doing.kind);

    if (isWriting && !wasWriting) {
      visibility.markAgain();
    }

    for (const watcher of watchers) {
      watcher.watch.publishStatus(status);
    }
  };

  const collectWatchers = (avatarID: string) =>
    [...watchers].filter((watcher) => watcher.avatarID === avatarID);

  const device = createDevice({
    ...ports,
    screens: {
      publishStatus: (status) => {
        loop.markStarted();

        publishStatus(status);
      },
      publishFrame: (avatarID, shown) => {
        for (const watcher of collectWatchers(avatarID)) {
          // a browser may freeze a hidden page for hours, with every message still in its queue
          if (!visibility.isHidden(watcher.page)) {
            watcher.watch.publishFrame(shown);
          }
        }
      },

      // it counts once, so one page alone hears of it, and a hidden one only when no other shows
      publishFight: (avatarID, news) => {
        const open = collectWatchers(avatarID);
        const seen = open.find((watcher) => !visibility.isHidden(watcher.page));
        const told = seen ?? open[0];

        told?.watch.publishFight(news);
      },

      // a page shows what every avatar has unsent, whichever one it watches
      publishChange: () => {
        for (const watcher of watchers) {
          if (watcher.avatarID !== null) {
            watcher.watch.publishChange();
          }
        }
      },
    },
    wakes: {
      subscribe: (onWake) => {
        const unsubscribe = ports.wakes.subscribe(onWake);

        wakes.add(onWake);

        return () => {
          wakes.delete(onWake);

          unsubscribe();
        };
      },
    },
  });

  const visibility = createVisibility({ ports, device, wakeAll });

  const loop = createRunLoop({
    device,
    session: ports.session,
    store: ports.store,
    wakeAll,
    onStop: () => {
      publishStatus(device.readStatus());
    },
  });

  const reads = createSaveReads(ports);

  // a page may call before the device has opened its save, and the answer then waits for that
  const callAfterStart =
    <Args extends ReadonlyArray<unknown>, Answer>(call: (...args: Args) => Promise<Answer>) =>
    async (...args: Args) => {
      await loop.waitForStart();

      return call(...args);
    };

  const openPage = (): Page => {
    const own = new Set<Watcher>();

    let isOpen = true;

    const page: Page = {
      calls: {
        ...reads,
        watch: async function* watch(input, signal) {
          if (!isOpen || signal?.aborted === true) {
            return;
          }

          // a device that is still starting can't say yet whether anyone is signed in
          const status = hasStatus ? device.readStatus() : null;
          const items = createWatch(status);
          const watcher = { avatarID: input.avatarID, page, watch: items };

          signal?.addEventListener('abort', items.end, { once: true });
          own.add(watcher);
          watchers.add(watcher);

          try {
            yield* items.read();
          } finally {
            signal?.removeEventListener('abort', items.end);
            own.delete(watcher);
            watchers.delete(watcher);
          }
        },
        setVisible: async (input) => {
          if (input.visible && isOpen) {
            visibility.show(page);
          } else {
            visibility.hide(page);
          }

          await visibility.waitForMark();
        },
        chooseAvatar: callAfterStart((input) => device.chooseAvatar(input.avatarID)),
        startStage: callAfterStart(device.startStage),
        leaveStage: callAfterStart(device.leaveStage),
        endRun: callAfterStart(device.endRun),
        setAtBreak: callAfterStart((input) => device.setAtBreak(input.atBreak)),
        writeChoice: callAfterStart(device.writeChoice),
        prepareGear: callAfterStart(device.prepareGear),
        releaseGear: callAfterStart(device.releaseGear),
        setAfterDefeat: callAfterStart((input) => device.setAfterDefeat(input.afterDefeat)),
        signIn: loop.signIn,
        signOut: callAfterStart(device.signOut),
        sendAll: callAfterStart(device.sendAll),
        askForNews: callAfterStart(device.askForNews),
        acknowledgeCloses: callAfterStart(async (input) => {
          const avatar = await readOwned(ports, input.avatarID);

          if (!avatar) {
            return { kind: 'moved' };
          }

          const point = {
            avatarID: input.avatarID,
            historyID: input.historyID,
            lastLinkID: avatar.play.lastLinkID,
          };

          return device.acknowledgeCloses(point, input.displayedIDs);
        }),
        dismissNotice: callAfterStart((input) => device.dismissNotice(input.noticeID)),
        writeName: callAfterStart(device.writeName),
        setOffline: device.setOffline,
        askToUpdate: device.askToUpdate,
      },
      close: () => {
        if (!isOpen) {
          return;
        }

        isOpen = false;

        for (const watcher of own) {
          watcher.watch.end();
        }

        visibility.hide(page);
      },
    };

    return page;
  };

  return { run: loop.run, openPage };
}
