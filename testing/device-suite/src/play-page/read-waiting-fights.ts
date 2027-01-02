import type { Page } from '@playwright/test';

// Reads how many fights the page says that its device still holds for the server.
export async function readWaitingFights(page: Page): Promise<number> {
  const line = await page.getByText(/^This device: saved · \d+ fight/u).textContent();

  return Number(/\d+/u.exec(line ?? '')?.[0]);
}
