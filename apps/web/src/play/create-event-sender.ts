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

// Sends each event to the web server, which adds who it was.
export function createEventSender(options: EventSenderOptions) {
  return async (event: GameEvent): Promise<void> => {
    if (event.name !== 'avatar_created') {
      await options.post('/api/product-events', event);

      return;
    }

    const visit = options.readVisit();

    if (visit !== null) {
      await options.post(UMAMI_PATHS.send, {
        type: 'event',
        payload: {
          ...visit,
          name: 'avatar-created',
          url: '/play/avatars/create',
          referrer: '',
          title: '',
        },
      });
    }
  };
}
