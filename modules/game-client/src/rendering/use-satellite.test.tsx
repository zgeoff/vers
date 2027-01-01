import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { SatelliteHost } from './satellite-host';
import { useSatellite } from './use-satellite';

function setupTest() {
  return {
    Owner: () => {
      useSatellite('viewer', <span>viewer content</span>);

      return null;
    },
  };
}

test('it registers its satellite element while mounted', () => {
  const ctx = setupTest();

  const rendered = render(
    <>
      <ctx.Owner />
      <SatelliteHost />
    </>,
  );

  expect(rendered.getByText('viewer content')).toBeInTheDocument();
});

test('it removes a satellite when its owner unmounts', () => {
  const ctx = setupTest();

  const rendered = render(
    <>
      <ctx.Owner />
      <SatelliteHost />
    </>,
  );

  rendered.rerender(<SatelliteHost />);

  expect(rendered.queryByText('viewer content')).not.toBeInTheDocument();
});
