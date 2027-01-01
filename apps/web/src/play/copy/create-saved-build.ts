import type { Clock } from '@zgeoff/std';
import { SET_PREFIX } from './constants';
import { isGamePath } from './is-game-path';
import type { PlayBuild } from './types';

const PAGE = '/play';

// the browser's own saved sets of files, by name
interface SavedSets {
  readonly readNames: () => Promise<ReadonlyArray<string>>;
  readonly remove: (name: string) => Promise<unknown>;
  readonly open: (name: string) => Promise<{
    readonly addAll: (urls: Array<string>) => Promise<void>;
    readonly match: (url: string, options: CacheQueryOptions) => Promise<Response | undefined>;
    readonly put: (url: string, answer: Response) => Promise<void>;
  }>;
}

interface SavedBuildParts {
  readonly build: PlayBuild;
  readonly sets: SavedSets;
  readonly clock: Pick<Clock, 'schedule'>;
  readonly origin: string;
  readonly send: (request: Request, init?: RequestInit) => Promise<Response>;
}

// One build of the game's page, saved whole on this device under a name of its own.
export function createSavedBuild(parts: SavedBuildParts) {
  const name = `${SET_PREFIX}${parts.build.id}`;

  const page = new URL(PAGE, parts.origin).href;

  const readSaved = async (url: string) => {
    const cache = await parts.sets.open(name);

    return cache.match(url, { ignoreVary: true });
  };

  const readPage = async (request: Request) => {
    const answer = await readFromServer(parts, request);

    if (answer) {
      return answer;
    }

    const saved = await readSaved(page);

    return saved ?? Response.error();
  };

  const readFile = async (request: Request) => {
    const saved = await readSaved(request.url);

    return saved ?? parts.send(request);
  };

  return {
    // It throws unless every file is there, and the browser then keeps the build that it has. A
    // server that has moved on to another build answers with another page.
    write: async () => {
      const answer = await parts.send(new Request(page, { cache: 'no-store' }));
      const hash = await readHash(answer.clone());

      if (hash !== parts.build.pageHash) {
        throw new Error('The server gave the page of another build');
      }

      const cache = await parts.sets.open(name);

      await cache.addAll(parts.build.files.map((path) => new URL(path, parts.origin).href));
      await cache.put(page, answer);
    },
    removeOthers: async () => {
      const names = await parts.sets.readNames();

      for (const other of names) {
        if (other.startsWith(SET_PREFIX) && other !== name) {
          await parts.sets.remove(other);
        }
      }
    },
    hasFile: (path: string) => parts.build.files.includes(path),

    // null for a request that is none of the page's, such as a call to a server
    answer: (request: Request): Promise<Response> | null => {
      const url = new URL(request.url);

      if (request.method !== 'GET' || url.origin !== parts.origin || !isGamePath(url.pathname)) {
        return null;
      }

      return request.mode === 'navigate' ? readPage(request) : readFile(request);
    },
  };
}

// how long a server has to send the page before the saved one opens
const PAGE_LIMIT_MS = 5000;

type ServerParts = Pick<SavedBuildParts, 'clock' | 'send'>;

// null when no whole page arrives in time, or when the server itself has failed
async function readFromServer(parts: ServerParts, request: Request): Promise<Response | null> {
  const controller = new AbortController();

  const cancel = parts.clock.schedule(() => {
    controller.abort();
  }, PAGE_LIMIT_MS);

  try {
    const answer = await parts.send(request, { signal: controller.signal });

    await answer.clone().arrayBuffer();

    return answer.status < 500 ? answer : null;
  } catch {
    return null;
  } finally {
    cancel();
  }
}

async function readHash(response: Response): Promise<string> {
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);

  return new Uint8Array(digest).toHex();
}
