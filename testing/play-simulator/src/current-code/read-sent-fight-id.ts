import { StartBodySchema } from './start-body-schema';

export async function readSentFightID(request: Request): Promise<string> {
  const sent: unknown = await request.json();

  return StartBodySchema.parse(sent).json.activityID;
}
