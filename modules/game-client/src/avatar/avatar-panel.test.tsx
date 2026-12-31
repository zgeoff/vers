import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { SatelliteHost } from '../rendering';
import { AvatarPanel } from './avatar-panel';

test('it renders the heading and the progression it is given', () => {
  const rendered = render(
    <AvatarPanel heading={<p>avatar content</p>} progression={<p>avatar progression</p>} />,
  );

  expect(rendered.getByText('avatar content')).toBeInTheDocument();
  expect(rendered.getByText('avatar progression')).toBeInTheDocument();
});

test('it registers the avatar satellite viewer while the panel is mounted', () => {
  const rendered = render(
    <>
      <AvatarPanel heading={null} progression={null} />
      <SatelliteHost />
    </>,
  );

  expect(rendered.getByTestId('avatar-viewer-stub')).toBeInTheDocument();
});

test('it removes the avatar satellite viewer once the panel unmounts', () => {
  const rendered = render(
    <>
      <AvatarPanel heading={null} progression={null} />
      <SatelliteHost />
    </>,
  );

  rendered.rerender(<SatelliteHost />);

  expect(rendered.queryByTestId('avatar-viewer-stub')).not.toBeInTheDocument();
});
