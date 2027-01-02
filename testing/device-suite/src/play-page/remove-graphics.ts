import type { BrowserContext } from '@playwright/test';

// Each page that opens in this context from now on finds neither WebGL2 nor WebGPU.
export async function removeGraphics(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;

    Object.defineProperty(Navigator.prototype, 'gpu', { value: undefined });
  });
}
