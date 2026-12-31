import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { setSceneState } from '../rendering';
import { SceneBackdrop } from './scene-backdrop';

test('it dims the world while the scene presentation is ambient', () => {
  setSceneState([{ presentation: 'focus' }]);

  const focused = render(<SceneBackdrop world={<p>world</p>} />);
  const focusedClassName = focused.container.firstElementChild?.className;

  focused.unmount();

  setSceneState([{ presentation: 'ambient' }]);

  const dimmed = render(<SceneBackdrop world={<p>world</p>} />);

  expect(dimmed.getByText('world')).toBeInTheDocument();
  expect(dimmed.container.firstElementChild?.className).not.toBe(focusedClassName);
});

test('it holds an empty canvas in place of a world that is turned off', () => {
  const rendered = render(<SceneBackdrop world={null} />);

  expect(rendered.container.querySelector('canvas')).toBeInTheDocument();
});
