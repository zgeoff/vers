import { ignoreRejection } from '@zgeoff/std';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameAddress, GameAddressSource } from '../../address';
import type { PlayKind } from '../../device/types';
import { pickRoute } from './pick-route';
import { repeatPress } from './repeat-press';
import { runSceneTransition } from './run-scene-transition';

// the app's address as the screens read it, which changes with the screen in one transition
export function useLiveAddress(source: GameAddressSource, kind: PlayKind): GameAddress {
  const [current, setCurrent] = useState(source.read);
  const shownPath = useRef(current);
  const transition = useRef<ViewTransition | null>(null);

  useEffect(() => {
    const follow = () => {
      const next = source.read();

      if (next === shownPath.current) {
        return;
      }

      shownPath.current = next;

      transition.current = runSceneTransition(pickRoute(next, kind) ?? {}, () => {
        setCurrent(next);
      });
    };

    const unsubscribe = source.subscribe(follow);

    // a screen's own effect runs before this one, and may have moved on already
    follow();

    return unsubscribe;
  }, [kind, source]);

  useEffect(() => {
    // a press that ends just after the last transition has begun in it
    const handleClick = (press: MouseEvent) => {
      if (transition.current !== null) {
        ignoreRejection(
          repeatPress(press, transition.current),
          'a screen that breaks reports its own fault',
        );
      }
    };

    document.addEventListener('click', handleClick);

    return () => {
      document.removeEventListener('click', handleClick);
    };
  }, []);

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
