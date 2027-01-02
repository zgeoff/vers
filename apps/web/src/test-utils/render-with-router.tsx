import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { AnyRouter } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { RouterAppContext } from '../routes/__root';

interface RenderWithRouterOptions {
  readonly reportFault?: (cause: unknown) => void;
  readonly routes?: Readonly<Record<string, Readonly<ReactElement>>>;
}

interface RenderWithRouterResult extends ReturnType<typeof render> {
  readonly router: AnyRouter;
}

export function renderWithRouter(
  ui: Readonly<ReactElement>,
  options?: Readonly<RenderWithRouterOptions>,
): RenderWithRouterResult {
  const rootRoute = createRootRouteWithContext<RouterAppContext>()({
    component: () => <Outlet />,
  });

  const indexRoute = createRoute({
    component: () => ui,
    getParentRoute: () => rootRoute,
    path: '/',
  });

  const declaredRoutes = Object.entries(options?.routes ?? {}).map(([path, element]) =>
    createRoute({
      component: () => element,
      getParentRoute: () => rootRoute,
      path,
    }),
  );

  // catches navigation to any other in-app path a rendered `<Link>` points at (e.g. clicking a
  // nav item), so it resolves instead of 404ing against this synthetic tree's single real route
  const catchAllRoute = createRoute({
    component: () => ui,
    getParentRoute: () => rootRoute,
    path: '$',
  });

  const router = createRouter({
    context: { reportFault: options?.reportFault ?? (() => {}) },
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute.addChildren([indexRoute, ...declaredRoutes, catchAllRoute]),
  });

  return { ...render(<RouterProvider router={router} />), router };
}
