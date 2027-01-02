import type { PlayPorts } from '@vers/device';
import { createServers } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import type { SiteRoute } from './app-calls/types';
import { startFolderDevice } from './start-folder-device';
import type { FolderDeviceParts } from './start-folder-device';
import type { RunningPlay } from './start-program';

interface AccountPlayParts
  extends
    SiteRoute,
    Pick<FolderDeviceParts, 'clock' | 'folder' | 'importRules' | 'openEngine' | 'wakes'> {
  readonly session: PlayPorts['session'] & {
    readonly read: () => { readonly isNew: boolean } | null;
    readonly markTaken: () => void;
  };
  readonly sendWithSession: SiteRoute['send'];
  readonly recordFault: (fault: unknown) => void;
}

// The avatars of whoever is signed in, which the site's services hold.
export async function startAccountPlay(parts: AccountPlayParts): Promise<RunningPlay> {
  const servers = createServers({
    origin: parts.site,
    clock: parts.clock,
    statNames,
    session: parts.session,
    send: parts.send,
    sendWithSession: parts.sendWithSession,
  });

  const device = await startFolderDevice({
    clock: parts.clock,
    folder: parts.folder,
    importRules: parts.importRules,
    openEngine: parts.openEngine,
    openGame: servers.openGame,
    session: parts.session,
    wakes: parts.wakes,
    faults: {
      recordFault: (fault) => {
        parts.recordFault(new Error(`The device reported ${fault.kind}`, { cause: fault }));
      },
    },
  });

  const own = device.openPage();

  return {
    play: Promise.resolve({
      openPage: device.openPage,
      server: servers.server,
      stop: device.stop,
    }),
    save: null,
    isOver: () => false,
    takeSignIn: async () => {
      if (parts.session.read()?.isNew !== true) {
        return;
      }

      const answer = await own.calls.signIn();

      // the next start asks again after one that stopped
      if (answer.kind !== 'stopped') {
        parts.session.markTaken();
      }
    },
  };
}
