import type { GameEvent } from '@vers/game-client/game';
import type { ProductEvent } from '@vers/product-events';
import { match } from 'ts-pattern';
import { UMAMI_PATHS } from '../lib/umami-paths';

interface SiteVisit {
  readonly website: string;
  readonly hostname: string;
  readonly language: string;
  readonly screen: string;
}

interface EventSenderOptions {
  readonly post: (path: string, body: object) => Promise<unknown>;

  // null where no one counts the site's visits
  readonly readVisit: () => SiteVisit | null;
}

// The player has opened the game's page. Umami counts an event that it gets with no name as a page
// view.
interface PageOpened {
  readonly name: 'page_opened';
  readonly path: string;

  // the address of the page that led here, or empty
  readonly referrer: string;
}

// Sends each event to the web server, which adds who it was.
export function createEventSender(options: EventSenderOptions) {
  const countOnSite = async (payload: object) => {
    const visit = options.readVisit();

    if (visit !== null) {
      await options.post(UMAMI_PATHS.send, {
        type: 'event',
        payload: { ...visit, title: '', ...payload },
      });
    }
  };

  return async (event: GameEvent | PageOpened): Promise<void> => {
    await match(event)
      .with({ name: 'avatar_created' }, () =>
        countOnSite({ name: 'avatar-created', url: '/play/avatars/create', referrer: '' }),
      )
      .with({ name: 'page_opened' }, (opened) =>
        countOnSite({ url: opened.path, referrer: opened.referrer }),
      )
      .otherwise((product: ProductEvent) => options.post('/api/product-events', product));
  };
}
