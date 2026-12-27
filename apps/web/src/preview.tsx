import '@fontsource/chakra-petch/latin-700.css';
import '@fontsource/manrope/latin-500.css';
import './styled-system/styles.css';
import './preview.css';
import {
  Link,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { Button, Text } from '@vers/design-system';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { recordPreviewFailure } from './fight/record-preview-failure';
import type { FightFrame } from './fight/types';
import { Engagement } from './shared/engagement';
import { FightView } from './shared/fight-view';
import { GameOutlet } from './shared/game-outlet';
import { GameSheet } from './shared/game-sheet';
import { getRouterOptions } from './shared/get-router-options';
import { ScreenLayout } from './shared/screen-layout';

const label = 'Fight 14 · Sample · No progress saved or rewards earned';
const column = 'preview-column';

function PreviewSheet(props: Readonly<{ children: ReactNode }>) {
  return <GameSheet home="/">{props.children}</GameSheet>;
}

function PreviewIndex() {
  return (
    <div className={column}>
      <ScreenLayout title="vers">
        <Text>{label}</Text>
        <Link to="/activity">Activity</Link>
      </ScreenLayout>
    </div>
  );
}

function Sample() {
  const [run, setRun] = useState(0);

  const handleRetry = () => {
    setRun(run + 1);
  };

  return <Run key={run} onRetry={handleRetry} />;
}

function Run(props: Readonly<{ onRetry: () => void }>) {
  const [frame, setFrame] = useState<FightFrame | null>();

  useEffect(() => {
    const controller = new AbortController();

    const options = { signal: controller.signal };
    let worker: Worker;

    try {
      worker = new Worker('/worker.js', { type: 'module' });
    } catch {
      recordPreviewFailure();

      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          setFrame(null);
        }
      });

      return () => {
        controller.abort();
      };
    }

    const stop = () => {
      if (!controller.signal.aborted) {
        controller.abort();
        worker.terminate();
      }
    };

    const fail = () => {
      recordPreviewFailure();
      stop();
      setFrame(null);
    };

    worker.addEventListener('error', fail, options);
    worker.addEventListener('messageerror', fail, options);

    worker.addEventListener(
      'message',
      (event: MessageEvent<FightFrame | null>) => {
        if (!event.data) {
          fail();

          return;
        }

        setFrame(event.data);

        if (event.data.end !== 'running') {
          stop();
        }
      },
      options,
    );

    return stop;
  }, []);

  return (
    <div className={column}>
      <Engagement>
        <Text>{label}</Text>
        {frame === undefined && <Text>Entering the woods…</Text>}
        {frame === null && <p role="alert">Fight could not load. Reload to try again.</p>}
        {frame && <FightView frame={frame} />}
        {frame && frame.end !== 'running' ? (
          <Button onClick={props.onRetry}>Fight again</Button>
        ) : null}
      </Engagement>
    </div>
  );
}

const root = createRootRoute();
const index = createRoute({ getParentRoute: () => root, path: '/', component: PreviewIndex });

const game = createRoute({
  getParentRoute: () => root,
  id: '_game',
  component: () => <GameOutlet sheet={PreviewSheet} />,
});

const activity = createRoute({ getParentRoute: () => game, path: 'activity', component: Sample });
const tree = root.addChildren([index, game.addChildren([activity])]);
const router = createRouter(getRouterOptions(tree, 'memory'));

const positions = new Map<string, number>();

let pending: ResizeObserver | undefined;

router.subscribe('onBeforeLoad', (event) => {
  const key = event.fromLocation?.state.__TSR_key;
  const dialog = document.querySelector('dialog');

  // A second navigation can interrupt restoration before the first frame.
  if (key !== undefined && key !== '' && (!pending || (dialog?.scrollTop ?? 0) !== 0)) {
    positions.set(key, dialog?.scrollTop ?? globalThis.scrollY);
  }

  pending?.disconnect();
  pending = undefined;
});

router.subscribe('onRendered', (event) => {
  const key = event.toLocation.state.__TSR_key;
  const top = key !== undefined && key !== '' ? (positions.get(key) ?? 0) : 0;
  const dialog = document.querySelector('dialog');
  const content = dialog?.querySelector('main');

  if (!dialog || !content || !top) {
    (dialog ?? globalThis).scrollTo(0, top);

    return;
  }

  // The loading sheet can be shorter than the saved position.
  const observer = new ResizeObserver(() => {
    if (dialog.scrollTop !== 0) {
      cancel();
    } else if (dialog.scrollHeight - dialog.clientHeight >= top) {
      cancel();

      dialog.scrollTo(0, top);
    }
  });

  const cancel = () => {
    observer.disconnect();

    if (pending === observer) {
      pending = undefined;
    }
  };

  dialog.addEventListener('scroll', cancel, { once: true });

  pending = observer;

  observer.observe(content);
});

const container = document.querySelector('#root');

if (container) {
  createRoot(container).render(<RouterProvider router={router} />);
}
