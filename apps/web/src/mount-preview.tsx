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
  useRouter,
} from '@tanstack/react-router';
import { Text } from '@vers/design-system';
import { GameSheet, ScreenLayout } from '@vers/game-client/layout';
import type { ComponentType, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameOutlet } from './shared/game-outlet';
import { getRouterOptions } from './shared/get-router-options';

export function mountPreview(
  Activity: ComponentType,
  label: string,
  Wrapper?: ComponentType<{ children: ReactNode }>,
) {
  const root = createRootRoute();

  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <PreviewIndex label={label} />,
  });

  const game = createRoute({
    getParentRoute: () => root,
    id: '_game',
    component: () => <GameOutlet sheet={PreviewSheet} />,
  });

  const activity = createRoute({
    getParentRoute: () => game,
    path: 'activity',
    component: () => <Activity />,
  });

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
    const page = <RouterProvider router={router} />;
    const treeRoot = Wrapper ? <Wrapper>{page}</Wrapper> : page;

    createRoot(container).render(treeRoot);
  }
}

const sample = new URL(location.href).searchParams.has('sample');

function PreviewIndex(props: Readonly<{ label: string }>) {
  return (
    <div className="preview-column">
      <ScreenLayout title="vers">
        <Text>{props.label}</Text>
        <Link to="/activity" search={sample ? { sample: true } : {}}>
          Activity
        </Link>
      </ScreenLayout>
    </div>
  );
}

function PreviewSheet(props: Readonly<{ children: ReactNode }>) {
  const router = useRouter();

  return (
    <GameSheet
      onClose={() => {
        router.navigate({ to: '/' });
      }}
    >
      {props.children}
    </GameSheet>
  );
}
