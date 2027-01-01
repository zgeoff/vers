import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AddressContext } from '../address/address-context';
import type { GameAddress, GamePath } from '../address/types';

export function renderWithAddress(ui: Readonly<ReactElement>, current = '/') {
  const opened: Array<GamePath> = [];

  const address: GameAddress = {
    current,
    buildHref: (path) => `/game${path}`,
    open: (path) => {
      opened.push(path);
    },
    replace: (path) => {
      opened.splice(-1, 1, path);
    },
  };

  const rendered = render(ui, {
    wrapper: (props) => <AddressContext value={address}>{props.children}</AddressContext>,
  });

  return { ...rendered, opened };
}
