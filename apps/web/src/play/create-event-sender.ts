import type { GameEvent } from '@vers/game-client/game';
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

// the player has opened the game's page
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
    if (event.name === 'avatar_created') {
      await countOnSite({ name: 'avatar-created', url: '/play/avatars/create', referrer: '' });
    } else if (event.name === 'page_opened') {
      // the site counts an event with no name as a page view
      await countOnSite({ url: event.path, referrer: event.referrer });
    } else {
      await options.post('/api/product-events', event);
    }
  };
}
