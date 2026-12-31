import invariant from 'tiny-invariant';
import type { TestPage } from '../types';

export async function readSaved(page: TestPage, avatarID: string) {
  const saved = await page.readAvatar({ avatarID });

  invariant(saved !== null && !('kind' in saved), JSON.stringify(saved));

  return saved;
}
