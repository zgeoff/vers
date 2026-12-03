import { expect } from '@playwright/test';
import { ActivityStatusSchema } from './activity-status-schema';

export async function expectServerHolds(
  mockActivityURL: string,
  activityID: string,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await fetch(`${mockActivityURL}/test/activity?id=${activityID}`);

        if (response.status !== 200) {
          return response.status;
        }

        const body: unknown = await response.json();

        return ActivityStatusSchema.parse(body);
      },
      { timeout: 30 * 1000 },
    )
    .toMatchObject({ status: 'stopped' });
}
