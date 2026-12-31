import type { AnchorHTMLAttributes } from 'react';
import { useContext } from 'react';
import invariant from 'tiny-invariant';
import { AddressContext } from './address-context';
import type { GamePath } from './types';

interface GameLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'> {
  readonly to: GamePath;
}

export function GameLink(props: Readonly<GameLinkProps>) {
  const { children, to, ...anchorProps } = props;
  const address = useContext(AddressContext);

  invariant(address, 'a screen links through the address of the app that hosts it');

  return (
    <a
      {...anchorProps}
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
