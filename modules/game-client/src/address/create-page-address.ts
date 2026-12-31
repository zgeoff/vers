import type { GameAddressSource, GamePath } from './types';

type PageWindow = Pick<Window, 'addEventListener' | 'history' | 'location' | 'removeEventListener'>;

// The address of a page whose game lives under a prefix, such as /play, in the page's own history.
export function createPageAddress(prefix: string, page: PageWindow): GameAddressSource {
  const listeners = new Set<() => void>();

  const buildHref = (path: GamePath) => `${prefix}${path}`;

  const tellAll = () => {
    for (const tell of listeners) {
      tell();
    }
  };

  return {
    read: () => {
      const path = page.location.pathname.slice(prefix.length);

      return path === '' ? '/' : path;
    },
    buildHref,
    open: (path) => {
      const href = buildHref(path);

      if (page.location.pathname !== href) {
        page.history.pushState(null, '', href);
      }

      tellAll();
    },
    replace: (path) => {
      page.history.replaceState(null, '', buildHref(path));

      tellAll();
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      page.addEventListener('popstate', onChange);

      return () => {
        listeners.delete(onChange);
        page.removeEventListener('popstate', onChange);
      };
    },
  };
}
