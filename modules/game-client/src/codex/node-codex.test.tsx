import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { NodeCodex } from './node-codex';

test('it shows a calm message for a low difficulty', () => {
  const rendered = render(<NodeCodex difficulty={1} />);

  expect(rendered.getByTestId('world-map-node-codex')).toHaveTextContent(
    /^The world is calm here, for now\.$/u,
  );
});

test('it shows a wary message for a mid difficulty', () => {
  const rendered = render(<NodeCodex difficulty={2} />);

  expect(rendered.getByTestId('world-map-node-codex')).toHaveTextContent(
    /^A faint hum lingers in this node, a remnant of some struggle long past\.$/u,
  );
});

test('it shows an ominous message for a high difficulty', () => {
  const rendered = render(<NodeCodex difficulty={5} />);

  expect(rendered.getByTestId('world-map-node-codex')).toHaveTextContent(
    /^The world here churns with old violence — tread carefully\.$/u,
  );
});
