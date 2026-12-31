import type { ReactNode } from 'react';
import { isWithinPath } from './is-within-path';
import type { GamePath } from './types';
import { useAddress } from './use-address';

interface GameLinkProps {
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly to: GamePath;
}

export function GameLink(props: Readonly<GameLinkProps>) {
  const { children, to, ...anchorProps } = props;
  const address = useAddress();

  return (
    <a
      {...anchorProps}
      aria-current={isWithinPath(address.current, to) ? 'page' : undefined}
      href={address.buildHref(to)}
      onClick={(event) => {
        // the browser itself handles a click that asks for a new tab, a window or a download
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        event.preventDefault();
        address.open(to);
      }}
    >
      {children}
    </a>
  );
}
