import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

export async function expectNoRefusalShown(page: Page): Promise<void> {
  const shownRefusal = await page.locator('body').getAttribute('data-shown-refusal');

  expect(shownRefusal, 'the page showed "Run could not be saved"').toBeNull();
}
