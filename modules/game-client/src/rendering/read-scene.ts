import { match } from 'ts-pattern';

// a new WebGL2 context, or null in a browser that gives none
type FindContext = () => Pick<WebGL2RenderingContext, 'getExtension'> | null;

// Whether the 3D scene can be drawn here, for a player whose setting leaves it on. WebGL2 alone
// decides: the renderer falls back to it when WebGPU fails, and throws without it.
export function readScene(
  setting: 'off' | 'on',
  findContext: FindContext,
): 'off' | 'on' | 'unsupported' {
  return match(setting)
    .with('off', () => 'off' as const)
    .with('on', () => (probeWebGL2(findContext) ? ('on' as const) : ('unsupported' as const)))
    .exhaustive();
}

function probeWebGL2(findContext: FindContext): boolean {
  const context = findContext();

  // a browser keeps only so many contexts, and drops the oldest past that
  context?.getExtension('WEBGL_lose_context')?.loseContext();

  return context !== null;
}
