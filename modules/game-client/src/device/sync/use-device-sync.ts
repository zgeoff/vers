import { useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { createBackgroundWork } from '@zgeoff/std';
import { useEffect, useRef, useState } from 'react';
import { match } from 'ts-pattern';
import { SAVE_KEY } from '../constants';
import { readPlayingAvatar } from '../read-playing-avatar';
import { setActiveAvatar } from '../state/set-active-avatar';
import { setChoice } from '../state/set-choice';
import { setDeviceStatus } from '../state/set-device-status';
import { setWatchedFrame } from '../state/set-watched-frame';
import { usePlayStore } from '../state/use-play-store';
import type { GameParts } from '../types';
import { useGameParts } from '../use-game-parts';
import { createRefresh } from './create-refresh';
import { followDevice } from './follow-device';
import { runChoice } from './run-choice';

// a page with no avatar still watches, for the device's status
const NO_AVATAR = 'none';
const CHOOSE_AGAIN_MS = 1000;

// Keeps what the page shows in step with the device, for as long as the game is mounted.
export function useDeviceSync() {
  const parts = useGameParts();
  const device = parts.device;
  const queryClient = useQueryClient();
  const avatarID = usePlayStore((state) => state.activeAvatarID);
  const hasLeft = usePlayStore((state) => state.hasLeft);
  const [fault, setFault] = useState<{ readonly cause: unknown } | null>(null);

  // one session for each load of the page, whichever avatars it plays
  const hasStarted = useRef(false);

  useEffect(() => {
    const aborter = new AbortController();

    const background = createBackgroundWork({
      onError: (cause) => {
        setFault({ cause });
      },
    });

    const showPlaying = () => followPlayingAvatar(parts, queryClient, aborter.signal);
    const refresh = createRefresh(() => queryClient.invalidateQueries({ queryKey: [SAVE_KEY] }));

    background.run('watch the device', () =>
      followDevice({
        device,
        avatarID: avatarID ?? NO_AVATAR,
        signal: aborter.signal,
        onStart: () => {
          background.run('read the save', refresh);

          background.run('say whether the page shows', () =>
            device.setVisible({ visible: !document.hidden }),
          );
        },
        onItem: (item) => {
          match(item)
            .with({ kind: 'frame' }, setWatchedFrame)
            .with({ kind: 'fight-started' }, (fight) => {
              parts.recordEvent({
                name: 'activity_started',
                properties: { activityID: fight.openID, nodeID: fight.nodeID },
              });
            })
            .with({ kind: 'fight-won' }, (fight) => {
              parts.recordEvent({
                name: 'activity_completed',
                properties: { activityID: fight.openID },
              });
            })
            .with({ kind: 'changed' }, () => {
              background.run('read the save', refresh);
            })
            .with({ kind: 'status' }, (said) => {
              setDeviceStatus(said.status);

              // another tab can choose another avatar while none plays, and then play it
              if (said.status.doing.kind === 'playing') {
                background.run('show the avatar that plays', showPlaying);
              }

              // a sign-in and a sign-out change the save with no word about one avatar
              background.run('read the save', refresh);
            })
            .exhaustive();
        },
      }),
    );

    return () => {
      aborter.abort();
    };
  }, [avatarID, device, parts, queryClient]);

  useEffect(() => {
    const aborter = new AbortController();

    const background = createBackgroundWork({
      onError: (cause) => {
        setFault({ cause });
      },
    });

    // a device that comes back has nothing saved, and opens the avatar again
    if (avatarID !== null && !hasLeft) {
      background.run('choose the avatar', () =>
        runChoice({
          device,
          avatarID,
          signal: aborter.signal,
          wait: () =>
            new Promise((resolve) => {
              setTimeout(resolve, CHOOSE_AGAIN_MS);
            }),
          onAnswer: (answer) => {
            setChoice(answer);

            if (answer === 'chosen' && !hasStarted.current) {
              hasStarted.current = true;

              parts.recordEvent({ name: 'session_started', properties: {} });
            }

            if (answer === 'another-avatar-is-playing') {
              background.run('show the avatar that plays', () =>
                followPlayingAvatar(parts, queryClient, aborter.signal),
              );
            }
          },
        }),
      );
    }

    return () => {
      aborter.abort();
    };
  }, [avatarID, device, hasLeft, parts, queryClient]);

  useEffect(() => {
    const background = createBackgroundWork({
      onError: (cause) => {
        setFault({ cause });
      },
    });

    const tellVisible = () => {
      background.run('say whether the page shows', () =>
        device.setVisible({ visible: !document.hidden }),
      );
    };

    const tellClosing = () => {
      background.run('say that the page closes', () => device.setVisible({ visible: false }));
    };

    // A browser can think that it is online when the game can't be reached, so only a call tells. This
    // one says so at once, where the next delivery could be a minute away.
    const askForNews = () => {
      background.run('ask whether the game answers', device.askForNews);
    };

    globalThis.addEventListener('offline', askForNews);
    globalThis.addEventListener('online', askForNews);
    document.addEventListener('visibilitychange', tellVisible);
    globalThis.addEventListener('pageshow', tellVisible);
    globalThis.addEventListener('pagehide', tellClosing);

    return () => {
      globalThis.removeEventListener('offline', askForNews);
      globalThis.removeEventListener('online', askForNews);
      document.removeEventListener('visibilitychange', tellVisible);
      globalThis.removeEventListener('pageshow', tellVisible);
      globalThis.removeEventListener('pagehide', tellClosing);
    };
  }, [device]);

  // only a bug gets here, so the page says that something went wrong
  if (fault) {
    throw fault.cause;
  }
}

// One avatar plays at a time on this device, so every tab shows that one. The node that this tab had
// open was picked for the avatar before, and opening it for this one would end its fight.
async function followPlayingAvatar(
  parts: GameParts,
  queryClient: QueryClient,
  signal: AbortSignal,
) {
  const playing = await readPlayingAvatar(parts.device);

  if (!playing || signal.aborted || playing.avatarID === usePlayStore.getState().activeAvatarID) {
    return;
  }

  // the other tab may have made it just now, and the game lets go of an avatar that no list has
  await queryClient.refetchQueries({ queryKey: [SAVE_KEY, 'listAvatars'] });

  if (signal.aborted) {
    return;
  }

  if (parts.address.read() === '/explore/current') {
    parts.address.replace('/explore');
  }

  setActiveAvatar(playing.avatarID);
}
