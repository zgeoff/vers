import { expect, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { CodexPanel } from './codex-panel';

test('it renders the codex heading and tabs', async () => {
  render(<CodexPanel />);

  const heading = await screen.findByRole('heading', { name: 'Codex' });

  expect(heading).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Reference' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Enemies' })).toBeInTheDocument();
});
