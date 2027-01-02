import { z } from 'zod';

// One guild, in a row that the players share. Nothing else says who is in it, so each change is one
// update.
export const rowSchema = z.strictObject({
  name: z.string(),
  leaderID: z.string(),
  memberIDs: z.array(z.string()),
  invitedIDs: z.array(z.string()),
});
