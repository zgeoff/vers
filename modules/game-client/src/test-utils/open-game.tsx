import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { DeviceLink } from '@vers/device-contract';
import { pick } from '@zgeoff/std';
import type { GamePath } from '../address';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import type { CopyState, GameEvent, GameParts } from '../device/types';
import { Game } from '../game/game';
import { buildStubParts } from './build-stub-parts';

interface OpenGameOptions {
  readonly device: DeviceLink;
  readonly path: string;
  readonly avatarID?: string | null;
  readonly openSignIn?: GameParts['openSignIn'];
  readonly openAccount?: GameParts['openAccount'];
  readonly takeSignOut?: GameParts['takeSignOut'];
  readonly endSession?: GameParts['endSession'];
  readonly readStorage?: GameParts['readStorage'];
  readonly scene?: GameParts['scene'];
  readonly play?: GameParts['play'];
  readonly copy?: CopyState;
  readonly update?: GameParts['copy']['update'];
}

// the whole game over a stub device, at a path, with no app around it
export function openGame(options: OpenGameOptions) {
  const listeners = new Set<() => void>();

  // where a step back leads, with the current address last
  const visited = [options.path];
  const chosen: Array<string | null> = [];
  const events: Array<GameEvent> = [];
  const readPath = () => visited.at(-1) ?? options.path;

  const tellListeners = () => {
    for (const tell of listeners) {
      tell();
    }
  };

  const open = (path: GamePath) => {
    visited.push(path);

    tellListeners();
  };

  const replace = (path: GamePath) => {
    visited.pop();

    open(path);
  };

  const copy = options.copy ?? { isSaved: true, hasUpdate: false };

  const parts = buildStubParts({
    device: options.device,
    address: {
      read: readPath,
      buildHref: (path) => `/game${path}`,
      open,
      replace,
      subscribe: (onChange) => {
        listeners.add(onChange);

        return () => {
          listeners.delete(onChange);
        };
      },
    },
    choice: {
      read: () => null,
      write: (avatarID) => {
        chosen.push(avatarID);
      },
    },
    ...pick(options, [
      'openSignIn',
      'openAccount',
      'takeSignOut',
      'endSession',
      'readStorage',
      'scene',
      'play',
    ]),
    copy: {
      read: () => copy,
      subscribe: () => () => {},
      update: options.update ?? (() => Promise.resolve(true)),
    },
    recordEvent: (event) => {
      events.push(event);
    },
  });

  const avatarID = options.avatarID === undefined ? 'sage' : options.avatarID;

  setActiveAvatar(avatarID);

  const rendered = render(
    <GamePartsContext value={parts}>
      <QueryClientProvider client={new QueryClient()}>
        <Game />
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const goBack = () => {
    visited.pop();

    tellListeners();
  };

  return { ...rendered, chosen, events, visited, readPath, open, goBack };
}
