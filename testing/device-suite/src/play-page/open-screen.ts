import type { Page } from '@playwright/test';

// Opens a screen from the menu. Each feature adds a button to it, and the last ones fold behind
// More when the window has no room for them all.
export async function openScreen(page: Page, name: string): Promise<void> {
  const menu = page.getByRole('navigation', { name: 'Game navigation' });
  const link = menu.getByRole('link', { name, exact: true });

  await menu.getByRole('link', { name: 'Settings' }).waitFor();

  if (!(await link.isVisible())) {
    await menu.getByRole('button', { name: 'More' }).click();
  }

  await link.click();
}
