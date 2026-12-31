import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import type { TestPage } from '../types';

// a device that has just started may still be signing in
export async function chooseAvatar(page: TestPage, avatarID: string) {
  await waitFor(async () => {
    const answer = await page.chooseAvatar({ avatarID });

    invariant(answer.kind === 'chosen', JSON.stringify(answer));
  });
}
