import * as db from '../db';
import { os } from './os';

export const changePassword = os.changePassword.handler(async (opts) => {
  const actingUserID = opts.context.actingUserID;
  const actingSessionID = opts.context.actingSessionID ?? null;

  if (actingUserID === null || actingSessionID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const user = db.userCollection.findFirst((query) => query.where({ id: actingUserID }));

  if (user === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  if (user.passwordVersion !== opts.input.passwordVersion) {
    throw opts.errors.PASSWORD_CHANGED({ data: {} });
  }

  await db.userCollection.update(user, {
    data(record) {
      record.password = opts.input.password;
      record.passwordVersion += 1;
    },
  });

  for (const session of db.sessionCollection.findMany((query) =>
    query.where({ userID: actingUserID }),
  )) {
    if (session.id !== actingSessionID) {
      db.sessionCollection.delete(session);
    }
  }

  return { updatedID: actingUserID };
});
