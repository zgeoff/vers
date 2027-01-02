import { render as renderRTL } from '@testing-library/react';
import type { ReactElement } from 'react';
import { cloneElement } from 'react';

type RenderResult = ReturnType<typeof renderRTL> & {
  readonly refresh: () => void;
};

export function render(ui: Readonly<ReactElement>): RenderResult {
  const rendered = renderRTL(ui);

  const refresh = () => {
    rendered.rerender(cloneElement(ui));
  };

  return Object.assign(rendered, { refresh });
}
