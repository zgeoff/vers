import type { AnyRoute } from '@tanstack/react-router';

export function getRouterOptions<Tree extends AnyRoute>(
  routeTree: Tree,
  storage: 'session' | 'memory' = 'session',
) {
  return { routeTree, scrollRestoration: storage === 'session' };
}
