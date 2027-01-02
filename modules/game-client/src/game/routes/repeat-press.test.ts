import { expect, mock, spyOn, test } from 'bun:test';
import { registerTestCleanup } from '@zgeoff/testing';
import { repeatPress } from './repeat-press';

function setupTest() {
  const link = document.createElement('a');
  const handlePress = mock<(press: MouseEvent) => void>();

  link.addEventListener('click', handlePress);
  document.body.append(link);

  const finished = Promise.withResolvers<undefined>();

  // the page's elements are under the picture until the transition has finished
  let isCovered = true;

  const transition = {
    finished: finished.promise,
    ready: Promise.resolve(undefined),
    types: new Set<string>(),
    updateCallbackDone: Promise.resolve(undefined),
    skipTransition: mock(() => {
      queueMicrotask(() => {
        isCovered = false;

        finished.resolve(undefined);
      });
    }),
  };

  const elementFromPoint = spyOn(document, 'elementFromPoint').mockImplementation((x, y) =>
    !isCovered && x === 10 && y === 20 ? link : document.documentElement,
  );

  registerTestCleanup(() => {
    elementFromPoint.mockRestore();
    link.remove();
  });

  // as the browser sends it, to an element that it chooses
  const press = async (element: Element, init: MouseEventInit) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init });

    element.dispatchEvent(event);

    await repeatPress(event, transition);
  };

  return { link, handlePress, transition, press };
}

test('it ends the transition and presses what lies under its picture, with the same keys held', async () => {
  const ctx = setupTest();

  await ctx.press(document.documentElement, { clientX: 10, clientY: 20, ctrlKey: true });

  expect(ctx.transition.skipTransition).toHaveBeenCalledTimes(1);
  expect(ctx.handlePress).toHaveBeenCalledTimes(1);

  expect(ctx.handlePress.mock.calls[0]?.[0]).toMatchObject({
    clientX: 10,
    clientY: 20,
    ctrlKey: true,
    target: ctx.link,
  });
});

test('it leaves a press that reached its element alone', async () => {
  const ctx = setupTest();

  await ctx.press(ctx.link, { clientX: 10, clientY: 20 });

  expect(ctx.transition.skipTransition).not.toHaveBeenCalled();
  expect(ctx.handlePress).toHaveBeenCalledTimes(1);
});

test('it drops the second press of a double click', async () => {
  const ctx = setupTest();

  await ctx.press(document.documentElement, { clientX: 10, clientY: 20, detail: 2 });

  expect(ctx.transition.skipTransition).not.toHaveBeenCalled();
  expect(ctx.handlePress).not.toHaveBeenCalled();
});

test('it presses nothing where only the root element lies, as under a dialog', async () => {
  const ctx = setupTest();
  const handleRootPress = mock<() => void>();

  document.documentElement.addEventListener('click', handleRootPress);

  registerTestCleanup(() => {
    document.documentElement.removeEventListener('click', handleRootPress);
  });

  await ctx.press(document.documentElement, { clientX: 500, clientY: 500 });

  // the player's own press, and no second one
  expect(handleRootPress).toHaveBeenCalledTimes(1);
});
