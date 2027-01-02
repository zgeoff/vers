import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { SatelliteHost } from '../rendering';
import { AvatarPanel } from './avatar-panel';

test('it renders the heading and each part of the sheet it is given', () => {
  const rendered = render(
    <AvatarPanel
      equipment={<p>avatar equipment</p>}
      heading={<p>avatar content</p>}
      progression={<p>avatar progression</p>}
      skills={<p>avatar skills</p>}
      stats={<p>avatar stats</p>}
    />,
  );

  expect(rendered.getByText('avatar content')).toBeInTheDocument();
  expect(rendered.getByText('avatar progression')).toBeInTheDocument();
  expect(rendered.getByText('avatar equipment')).toBeInTheDocument();
  expect(rendered.getByText('avatar skills')).toBeInTheDocument();
  expect(rendered.getByText('avatar stats')).toBeInTheDocument();
});

test('it registers the avatar satellite viewer while the panel is mounted', () => {
  const rendered = render(
    <>
      <AvatarPanel equipment={null} heading={null} progression={null} skills={null} stats={null} />
      <SatelliteHost />
    </>,
  );

  expect(rendered.getByTestId('avatar-viewer-stub')).toBeInTheDocument();
});

test('it removes the avatar satellite viewer once the panel unmounts', () => {
  const rendered = render(
    <>
      <AvatarPanel equipment={null} heading={null} progression={null} skills={null} stats={null} />
      <SatelliteHost />
    </>,
  );

  rendered.rerender(<SatelliteHost />);

  expect(rendered.queryByTestId('avatar-viewer-stub')).not.toBeInTheDocument();
});
