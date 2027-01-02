import { createHash } from 'node:crypto';
import { desktopReleaseSchema } from '@vers/scripts/desktop-release-schema';
import type { Clock } from '@zgeoff/std';
import type { SystemName } from '../system/types';

// the builds that the app has downloaded
interface Builds {
  // the newest whole build that is newer than the one that runs, and null without one
  readonly readNewer: () => number | null;

  // adds a build whose folder the caller fills, and which counts only once it is whole
  readonly add: (build: number, fill: (folder: string) => Promise<void>) => Promise<void>;

  // for the next start of the app
  readonly choose: (build: number) => void;
  readonly removeOld: () => void;
}

interface UpdatesParts {
  // the number of the build that runs
  readonly build: number;
  readonly builds: Builds;

  // the address that all releases are under
  readonly releases: string;
  readonly system: SystemName;
  readonly send: (request: Request) => Promise<Response>;
  readonly unpack: (archive: Uint8Array, folder: string) => Promise<void>;
  readonly clock: Pick<Clock, 'sleep'>;
  readonly recordFault: (fault: unknown) => void;

  // a newer build is here, whole
  readonly onReady: () => void;
}

interface Updates {
  // looks for a newer build now, and then every hour
  readonly watch: () => Promise<never>;

  // Chooses the newer build for the next start, and looks for one first when none is here. False
  // when there is none.
  readonly install: () => Promise<boolean>;

  // true once the app must start again as another build
  readonly isChosen: () => boolean;
}

const HOUR_MS = 60 * 60_000;
const LOOK_LIMIT_MS = 30_000;

// a slow connection takes a while over 60 MB
const DOWNLOAD_LIMIT_MS = HOUR_MS;

// Keeps the app up to date from its releases. A build is downloaded and checked before the player
// hears of it, and only the player's press installs it.
export function createUpdates(parts: UpdatesParts): Updates {
  const builds = parts.builds;
  let checking: Promise<void> | null = null;
  let isChosen = false;

  const download = async () => {
    const reply = await read(parts, 'latest/download/desktop.json', LOOK_LIMIT_MS);

    if (reply === null) {
      return;
    }

    const release = desktopReleaseSchema.parse(JSON.parse(new TextDecoder().decode(reply)));

    if (release.build <= (builds.readNewer() ?? parts.build)) {
      return;
    }

    const file = release.files[parts.system];

    const bytes = await read(
      parts,
      `download/desktop-${release.build}/${file.name}`,
      DOWNLOAD_LIMIT_MS,
    );

    if (bytes === null) {
      return;
    }

    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      throw new Error(`The download of build ${release.build} is not the file of its release`);
    }

    await builds.add(release.build, (folder) => parts.unpack(bytes, folder));
  };

  const tellWhenReady = () => {
    if (builds.readNewer() !== null) {
      parts.onReady();
    }
  };

  const check = async () => {
    try {
      await download();
    } catch (error) {
      parts.recordFault(error);
    }

    checking = null;

    tellWhenReady();
  };

  // one download at a time, whoever asks
  const checkOnce = () => {
    checking ??= check();

    return checking;
  };

  return {
    watch: async () => {
      try {
        builds.removeOld();
      } catch (error) {
        // a file that the system still holds goes at a later start
        parts.recordFault(error);
      }

      // an earlier run may have left one, and the next answer can take long
      tellWhenReady();

      for (;;) {
        await checkOnce();

        await parts.clock.sleep(HOUR_MS);
      }
    },
    install: async () => {
      if (builds.readNewer() === null) {
        await checkOnce();
      }

      const newer = builds.readNewer();

      if (newer === null) {
        return false;
      }

      builds.choose(newer);

      isChosen = true;

      return true;
    },
    isChosen: () => isChosen,
  };
}

// null without a whole answer, as with no connection or before the first release
async function read(
  parts: Pick<UpdatesParts, 'releases' | 'send'>,
  path: string,
  limitMs: number,
): Promise<Uint8Array | null> {
  try {
    const reply = await parts.send(
      new Request(`${parts.releases}/${path}`, { signal: AbortSignal.timeout(limitMs) }),
    );

    return reply.ok ? await reply.bytes() : null;
  } catch {
    return null;
  }
}
