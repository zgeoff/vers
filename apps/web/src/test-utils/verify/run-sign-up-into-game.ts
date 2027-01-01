import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { runSignUp } from './run-sign-up';
import type { SignUp } from './run-sign-up';

interface SignUpJourney extends SignUp {
  readonly avatarName: string;
}

export async function runSignUpIntoGame(
  page: Page,
  journey: Readonly<SignUpJourney>,
): Promise<void> {
  await runSignUp(page, journey);

  await expect(page).toHaveURL(/\/avatars\/create$/u, { timeout: 20_000 });

  const nameField = page.getByLabel('Name', { exact: true });

  // the create-avatar form's client mount replaces the server-rendered markup, so a name typed
  // before the swap passes a value assertion yet submits as an empty form. An empty submit is
  // rejected server-side without creating anything, so the whole fill-and-submit cycle retries.
  await expect(async () => {
    if (new URL(page.url()).pathname !== '/explore') {
      await nameField.fill(journey.avatarName);

      await expect(nameField).toHaveValue(journey.avatarName, { timeout: 1000 });

      await page.getByRole('button', { name: 'Create Avatar' }).click();
    }

    await expect(page).toHaveURL(/\/explore$/u, { timeout: 5000 });
  }).toPass({ timeout: 20_000 });
}
