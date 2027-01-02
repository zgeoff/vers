import type { Page } from '@playwright/test';

// Takes the canvas and WebGPU away from each document the page opens from now on, as a browser with
// no graphics for the page does. It runs before the page's first document, so no reload applies it.
export function removeGraphics(page: Page): Promise<void> {
  return page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;

    Object.defineProperty(Navigator.prototype, 'gpu', { value: undefined });
  });
}
