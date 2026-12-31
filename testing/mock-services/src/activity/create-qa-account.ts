import * as db from '../db';
import { os } from './os';

export const createQAAccount = os.createQAAccount.handler(async (opts) => {
  const name = opts.input.user;

  if (db.avatarCollection.findFirst((query) => query.where({ name })) !== undefined) {
    throw opts.errors.CONFLICT({ data: { field: 'avatarName' } });
  }

  const avatar = await db.avatarCollection.create({
    isQA: true,
    level: opts.input.level,
    name,
    userID: opts.input.userID,
  });

  return {
    avatar: { id: avatar.id, level: avatar.level, name: avatar.name, xp: avatar.xp },
    runs: [],
  };
});
