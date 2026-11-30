import { writeFile } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';

export async function writeSnapshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const snapshot = await page.evaluate(() => globalThis.__versQA?.snapshot());

  await writeFile(testInfo.outputPath(name), JSON.stringify(snapshot, null, 2));

  await testInfo.attach(name, { contentType: 'application/json', path: testInfo.outputPath(name) });
}
