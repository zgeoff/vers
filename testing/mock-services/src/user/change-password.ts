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

  const sessions = db.sessionCollection.findMany((query) => query.where({ userID: actingUserID }));

  if (!sessions.some((session) => session.id === actingSessionID)) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  await db.userCollection.update(user, {
    data(record) {
      record.password = opts.input.password;
      record.passwordVersion += 1;
    },
  });

  for (const session of sessions) {
    if (session.id !== actingSessionID) {
      db.pendingTransactionCollection.deleteMany((query) => query.where({ sessionID: session.id }));
      db.sessionCollection.delete(session);
    }
  }

  return { updatedID: actingUserID };
});
