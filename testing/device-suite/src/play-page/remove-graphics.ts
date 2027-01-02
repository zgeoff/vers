import type { Page } from '@playwright/test';

// Takes the canvas and WebGPU away from each document the page opens from now on, as a browser with
// no graphics for the page does. Call it before the page's first document: a reload that applies it
// later cancels the first load's requests, and WebKit logs each cancelled one as a console error.
export async function removeGraphics(page: Page): Promise<void> {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;

    Object.defineProperty(Navigator.prototype, 'gpu', { value: undefined });
  });
}
