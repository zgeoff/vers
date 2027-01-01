import { expect, test } from 'bun:test';
import { render, screen } from '@testing-library/react';
import { StatusPill } from './status-pill';

test('it abbreviates the effect name to a glyph and carries the full name for hover', () => {
  render(<StatusPill kind="buff" name="Fortified" />);

  expect(screen.getByText('FO')).toBeInTheDocument();
  expect(screen.getByTitle('Fortified')).toBeInTheDocument();
});
