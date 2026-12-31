import * as db from '../db';
import { os } from './os';

export const verifyPassword = os.verifyPassword.handler((opts) => {
  const user = db.userCollection.findFirst((query) => query.where({ email: opts.input.email }));

  if (user === undefined || user.password !== opts.input.password) {
    return { success: false };
  }

  return { passwordVersion: user.passwordVersion, success: true, userID: user.id };
});
