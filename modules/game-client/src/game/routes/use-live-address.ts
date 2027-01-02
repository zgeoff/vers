import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameAddress, GameAddressSource } from '../../address';
import { pickRoute } from './pick-route';
import { runSceneTransition } from './run-scene-transition';

// the app's address as the screens read it, which changes with the screen in one transition
export function useLiveAddress(source: GameAddressSource): GameAddress {
  const [current, setCurrent] = useState(source.read);
  const shownPath = useRef(current);

  useEffect(() => {
    const follow = () => {
      const next = source.read();

      if (next === shownPath.current) {
        return;
      }

      shownPath.current = next;

      runSceneTransition(pickRoute(next) ?? {}, () => {
        setCurrent(next);
      });
    };

    const unsubscribe = source.subscribe(follow);

    // a screen's own effect runs before this one, and may have moved on already
    follow();

    return unsubscribe;
  }, [source]);

  return useMemo(
    () => ({
      current,
      buildHref: source.buildHref,
      open: source.open,

      // This screen still shows for a moment after the player has gone to another one, and then it no
      // longer says where they go.
      replace: (path) => {
        if (source.read() === current) {
          source.replace(path);
        }
      },
    }),
    [current, source],
  );
}
