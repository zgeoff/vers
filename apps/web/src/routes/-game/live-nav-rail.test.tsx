import { expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActivityFailureAction } from '@vers/idle-core';
import { createMockActivitySnapshot } from '@vers/idle-core/test-utils';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { setIdleWorkerHandle } from '../../test-utils/set-idle-worker-handle';
import { LiveNavRail } from './live-nav-rail';

test('it links every destination to its route for an account with no avatar', async () => {
  setIdleWorkerHandle({
    activity: createMockActivitySnapshot(),
    client: undefined,
    failureAction: ActivityFailureAction.Abort,
    initialized: true,
    writerAbortSignal: new AbortController().signal,
  });

  renderWithRouter(<LiveNavRail />);

  await screen.findByRole('link', { name: 'Create avatar' });

  const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));

  expect(hrefs).toStrictEqual([
    '/avatars/create',
    '/activity',
    '/respite',
    '/explore',
    '/avatar',
    '/stash',
    '/codex',
    '/settings',
  ]);
});

test('it marks the followed destination as the current page', async () => {
  const user = userEvent.setup();

  renderWithRouter(<LiveNavRail />);

  const stashLink = await screen.findByRole('link', { name: /Stash/u });

  expect(stashLink).not.toHaveAttribute('aria-current');

  await user.click(stashLink);

  expect(screen.getByRole('link', { name: /Stash/u })).toHaveAttribute('aria-current', 'page');
});
