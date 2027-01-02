import type { PlayPorts } from '@vers/device';
import { createServers } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import type { SiteRoute } from './app-calls/types';
import { createPlayTrouble } from './create-play-trouble';
import type { TroubleParts } from './create-play-trouble';
import { startFolderDevice } from './start-folder-device';
import type { FolderDeviceParts } from './start-folder-device';
import type { ProgramPlay, RunningPlay } from './start-program';

interface AccountPlayParts
  extends
    SiteRoute,
    TroubleParts,
    Pick<FolderDeviceParts, 'clock' | 'folder' | 'importRules' | 'openEngine' | 'wakes'> {
  readonly session: PlayPorts['session'] & {
    readonly read: () => { readonly isNew: boolean } | null;
    readonly markTaken: () => void;
  };
  readonly sendWithSession: SiteRoute['send'];
}

// The avatars of whoever is signed in, which the site's services hold.
export function startAccountPlay(parts: AccountPlayParts): RunningPlay {
  const play = Promise.withResolvers<ProgramPlay>();
  const trouble = createPlayTrouble(parts);

  const servers = createServers({
    origin: parts.site,
    clock: parts.clock,
    statNames,
    session: parts.session,
    send: parts.send,
    sendWithSession: parts.sendWithSession,
  });

  trouble.run('play with the account', async () => {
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

    if (device === null) {
      trouble.write('newer');
    } else {
      play.resolve({ openPage: device.openPage, server: servers.server, stop: device.stop });
    }
  });

  return {
    play: play.promise,
    save: null,
    isOver: trouble.isOver,
    takeSignIn: async () => {
      if (parts.session.read()?.isNew !== true) {
        return;
      }

      const opened = await play.promise;
      const answer = await opened.openPage().calls.signIn();

      // the next start asks again after one that stopped
      if (answer.kind !== 'stopped') {
        parts.session.markTaken();
      }
    },
  };
}
