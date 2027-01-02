import { oc } from '@orpc/contract';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

// letters, in words with one space between them
export const guildNameSchema = z
  .string()
  .min(3)
  .max(24)
  .regex(/^[A-Za-z]+(?: [A-Za-z]+)*$/u);

const avatarIDs = toListSchema(z.array(nameSchema));

const guild = z.strictObject({
  guildID: nameSchema,
  name: guildNameSchema,
  leaderID: nameSchema,

  // the oldest member first, and the leader is among them
  memberIDs: avatarIDs,
  invitedIDs: avatarIDs,
});

const invitation = guild.pick({ guildID: true, name: true, leaderID: true });
const invitations = toListSchema(z.array(invitation));

// the guild that the page showed, so an old page never acts on a guild that the player joined since
const target = z.strictObject({ guildID: nameSchema });
const newcomer = target.extend({ name: nameSchema });
const nextLeader = target.extend({ avatarID: nameSchema });

export const contract = {
  // what the caller's avatar is in, and what it is invited to
  readGuild: oc
    .input(z.strictObject({}))
    .output(z.strictObject({ guild: guild.nullable(), invitations })),
  create: oc
    .input(z.strictObject({ name: guildNameSchema }))
    .output(buildAnswer(['done', 'in-a-guild'])),
  invite: oc
    .input(newcomer)
    .output(buildAnswer(['done', 'no-such-avatar', 'already-in', 'not-leader', 'unknown'])),
  accept: oc.input(target).output(buildAnswer(['done', 'in-a-guild', 'gone', 'full'])),
  decline: oc.input(target).output(buildAnswer(['done'])),
  handOver: oc.input(nextLeader).output(buildAnswer(['done', 'not-leader', 'not-member'])),
  leave: oc.input(target).output(buildAnswer(['done', 'leads'])),
  disband: oc.input(target).output(buildAnswer(['done', 'not-leader'])),
};

function buildAnswer<const Kind extends string>(kinds: ReadonlyArray<Kind>) {
  return z.strictObject({ kind: z.enum(kinds) });
}
