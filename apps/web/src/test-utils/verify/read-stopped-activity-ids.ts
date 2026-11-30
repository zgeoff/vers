import * as z from 'zod';

const ActivityListSchema = z.array(z.object({ id: z.string(), status: z.string() }));

export async function readStoppedActivityIDs(
  mockActivityURL: string,
): Promise<ReadonlyArray<string>> {
  const response = await fetch(`${mockActivityURL}/test/activities`);
  const body: unknown = await response.json();

  return ActivityListSchema.parse(body)
    .filter((activity) => activity.status === 'stopped')
    .map((activity) => activity.id);
}
