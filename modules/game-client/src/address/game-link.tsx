import { Button } from '@vers/design-system';
import type { MouseEvent, ReactNode } from 'react';
import { isWithinPath } from './is-within-path';
import type { GamePath } from './types';
import { useAddress } from './use-address';

interface GameLinkProps {
  readonly 'aria-label'?: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly look?: 'button';

  // runs before this page goes there, and never for a link that opens in a new tab
  readonly onOpen?: (() => void) | undefined;
  readonly to: GamePath;
}

export function GameLink(props: Readonly<GameLinkProps>) {
  const { children, look, onOpen, to, ...given } = props;
  const address = useAddress();

  const anchorProps = {
    ...given,
    'aria-current': isWithinPath(address.current, to) ? ('page' as const) : undefined,
    href: address.buildHref(to),
    onClick: (event: MouseEvent) => {
      // the browser itself handles a click that asks for a new tab, a window or a download
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      event.preventDefault();
      onOpen?.();
      address.open(to);
    },
  };

  if (look === 'button') {
    return (
      <Button {...anchorProps} as="a">
        {children}
      </Button>
    );
  }

  return <a {...anchorProps}>{children}</a>;
}
