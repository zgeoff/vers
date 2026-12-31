import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import type { GameParts } from '../device/types';
import { CentredMessage } from './frame/centred-message';
import { Game } from './game';

// Shows the whole game in the container, over the parts that the app picked. The answer takes it
// down again.
export function mountGame(container: Element, parts: GameParts): () => void {
  const queryClient = new QueryClient({
    mutationCache: new MutationCache({ onError: parts.recordFault }),
    queryCache: new QueryCache({ onError: parts.recordFault }),
  });

  setActiveAvatar(parts.choice.read());

  // that screen starts a fight on the node that the player picked, and a page that has just loaded
  // has none picked
  if (parts.address.read() === '/explore/current') {
    parts.address.replace('/explore');
  }

  const root = createRoot(container, {
    onUncaughtError: (error) => {
      parts.recordFault(error);

      root.render(
        <CentredMessage
          action="Try again"
          onAct={() => {
            root.render(game);
          }}
          text="An unexpected error interrupted this page."
          title="Something went wrong"
        />,
      );
    },
  });

  const game = (
    <StrictMode>
      <GamePartsContext value={parts}>
        <QueryClientProvider client={queryClient}>
          <Game />
        </QueryClientProvider>
      </GamePartsContext>
    </StrictMode>
  );

  root.render(game);

  return () => {
    root.unmount();
  };
}
