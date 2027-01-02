interface Browser {
  readonly createCanvas: () => Pick<HTMLCanvasElement, 'getContext'>;

  // undefined in a browser with no WebGPU
  readonly gpu: { readonly requestAdapter: () => Promise<object | null> } | undefined;
}

// Whether the 3D scene can be drawn here, for a player whose setting leaves it on. The renderer
// draws with WebGPU or WebGL2, and throws without either.
export async function readScene(
  setting: 'off' | 'on',
  browser: Browser,
): Promise<'off' | 'on' | 'unsupported'> {
  if (setting === 'off') {
    return 'off';
  }

  const context = browser.createCanvas().getContext('webgl2');

  if (context) {
    // a browser keeps only so many contexts, and drops the oldest past that
    context.getExtension('WEBGL_lose_context')?.loseContext();

    return 'on';
  }

  const adapter = await browser.gpu?.requestAdapter();

  return adapter ? 'on' : 'unsupported';
}
