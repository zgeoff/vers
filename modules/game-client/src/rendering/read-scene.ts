import { match } from 'ts-pattern';

type CreateCanvas = () => Pick<HTMLCanvasElement, 'getContext'>;

// Whether the 3D scene can be drawn here, for a player whose setting leaves it on. WebGL2 alone
// decides: the renderer falls back to it when WebGPU fails, and throws without it.
export function readScene(
  setting: 'off' | 'on',
  createCanvas: CreateCanvas,
): 'off' | 'on' | 'unsupported' {
  return match(setting)
    .with('off', () => 'off' as const)
    .with('on', () => (probeWebGL2(createCanvas) ? ('on' as const) : ('unsupported' as const)))
    .exhaustive();
}

function probeWebGL2(createCanvas: CreateCanvas): boolean {
  const context = createCanvas().getContext('webgl2');

  // a browser keeps only so many contexts, and drops the oldest past that
  context?.getExtension('WEBGL_lose_context')?.loseContext();

  return context !== null;
}
