import type { Page } from '@playwright/test';

// an outcome can leave the screen as fast as it lands, when the next run of the node goes live, so
// the page marks every render of each one
export async function markOutcomeRenders(page: Page): Promise<void> {
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const text = document.body.textContent;

      if (text.includes('Run could not be saved')) {
        document.body.dataset['shownRefusal'] = 'true';
      }

      if (text.includes('Encounter cleared') || text.includes('Your avatar fell')) {
        document.body.dataset['shownOutcome'] = 'true';
      }
    });

    observer.observe(document.body, { characterData: true, childList: true, subtree: true });
  });
}
