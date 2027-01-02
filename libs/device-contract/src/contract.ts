import { eventIterator, oc } from '@orpc/contract';
import { jsonSchema } from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { deviceRefusalSchema } from './device-refusal-schema';
import { deviceStatusSchema } from './device-status-schema';
import { frameSchema } from './frame-schema';
import { savedAvatarSchema } from './saved-avatar-schema';
import { serverContract } from './server-contract';

const id = z.string().min(1);
const avatarID = id;
const stageID = id;
const avatarSchema = z.strictObject({ avatarID });

// effect names what took the life, and is null for the hit of a skill
const hitSchema = z.strictObject({ by: id, to: id, effect: id.nullable(), lostMilli: z.int() });

// it names its stage, so a page can drop the frame of one that it doesn't show
const watchedFrameSchema = z.strictObject({
  kind: z.literal('frame'),
  stageID,
  activityID: id,
  frame: frameSchema,
  end: z.enum(['defeated', 'running', 'won']),

  // of a defeat. Either limit means that the fight ran too long and was stopped
  cause: z.enum(['death', 'event-limit', 'time-limit']).nullable(),

  // the entry that closed the fight, null while it goes on
  closeID: id.nullable(),
  hits: toListSchema(z.array(hitSchema)),
});

const watchedSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('status'), status: deviceStatusSchema }),
  z.strictObject({ kind: z.literal('changed') }),
  watchedFrameSchema,

  // one page alone gets each of these, for the events that count what players do. openID is the entry
  // that opened the fight.
  z.strictObject({ kind: z.literal('fight-started'), openID: id, nodeID: id }),
  z.strictObject({ kind: z.literal('fight-won'), openID: id }),
]);

const listedAvatarSchema = z.strictObject({
  avatarID,
  name: id,
  way: z.enum(['self-found', 'trade']),

  // null until the device has a rules file that can read the avatar
  level: z.int().positive().nullable(),
});

const titleSchema = z.strictObject({
  kind: z.enum(['affix', 'base', 'counted', 'craft', 'enemy', 'rarity']),
  name: id,
  title: id,
});

// how a screen words a line of this stat
const statSchema = z.strictObject({ stat: id, title: id, unit: z.enum(['chance', 'points']) });

const skillSchema = z.strictObject({
  skillID: id,
  title: id,

  // each use rolls its damage between these, both among them
  leastMilli: z.int(),
  mostMilli: z.int(),
  attackMs: z.int().positive(),
});

// stages counts the fights of one run
const activitySchema = z.strictObject({ activityID: id, title: id, stages: z.int().positive() });

const effectSchema = z.strictObject({
  effectID: id,
  title: id,

  // whether it helps its fighter or harms it
  kind: z.enum(['buff', 'debuff']),
});

// takes lists the classes of item that fit
const slotSchema = z.strictObject({ slot: id, title: id, takes: toListSchema(z.array(id)) });

const contentSchema = z.strictObject({
  contentVersion: id,

  // what the avatar can start next, in the order to offer
  activities: toListSchema(z.array(activitySchema)),
  titles: toListSchema(z.array(titleSchema)),
  stats: toListSchema(z.array(statSchema)),
  effects: toListSchema(z.array(effectSchema)),

  // what the avatar can choose now. The first is the skill of one that never chose
  skills: toListSchema(z.array(skillSchema)),

  // what an avatar can wear gear in, in the order to show
  slots: toListSchema(z.array(slotSchema)),
});

const nodeSchema = z.strictObject({
  nodeID: id,
  node: jsonSchema,
  isCleared: z.boolean(),
  canStart: z.boolean(),
});

const lostPlaySchema = z.strictObject({
  fights: z.int().nonnegative(),
  playedMs: z.int().nonnegative(),
});

const noticeSchema = z.strictObject({
  id,
  accountID: id,
  avatarID: avatarID.nullable(),
  reason: id,
  lost: lostPlaySchema.nullable(),
});

// next goes on with the run that is at a break
const runSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('start'), activityID: id, nodeID: id }),
  z.strictObject({ kind: z.literal('next') }),
]);

const refusedSchema = z.strictObject({ kind: z.literal('refused'), reason: deviceRefusalSchema });

const chosenSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('chosen') }),
  refusedSchema,
]);

const tapSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('written') }),
  refusedSchema,
  z.strictObject({ kind: z.literal('stopped'), reason: z.literal('cannot-save') }),
]);

const readiedSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ready') }),
  refusedSchema,
  z.strictObject({ kind: z.literal('stopped'), reason: z.literal('cannot-save') }),
]);

const wearSchema = z.strictObject({ slot: id, itemID: id.nullable() });
const skillChoiceSchema = z.strictObject({ skillID: id });

const choiceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ avatarID, kind: z.literal('wear'), body: wearSchema }),
  z.strictObject({ avatarID, kind: z.literal('choose-skill'), body: skillChoiceSchema }),
]);

const gearSchema = z.strictObject({ avatarID, itemID: id });

const signedInSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['signed-in', 'later-sign-in-won']) }),
  z.strictObject({
    kind: z.literal('stopped'),
    reason: z.enum([...deviceRefusalSchema.options, 'cannot-save']),
  }),
]);

const signedOutSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['signed-out', 'signed-in-since', 'no-answer']) }),
  z.strictObject({ kind: z.literal('more-unsent'), unsent: lostPlaySchema }),
]);

// an avatar can get a new history while the page still shows closes of the old one
const seenClosesSchema = z.strictObject({
  avatarID,
  historyID: id,
  displayedIDs: toListSchema(z.array(id)),
});

const savedSchema = z.strictObject({ kind: z.enum(['cannot-save', 'ended', 'moved', 'saved']) });

export const contract = {
  watch: oc
    .input(z.strictObject({ avatarID: avatarID.nullable() }))
    .output(eventIterator(watchedSchema)),
  listAvatars: oc.output(toListSchema(z.array(listedAvatarSchema))),
  readAvatar: oc.input(avatarSchema).output(savedAvatarSchema.nullable()),
  readContent: oc.input(avatarSchema).output(contentSchema.nullable()),
  readMap: oc.input(avatarSchema).output(toListSchema(z.array(nodeSchema))),
  readNotices: oc.output(toListSchema(z.array(noticeSchema))),
  readUnsent: oc.output(lostPlaySchema.extend({ accountID: id.nullable() })),
  setVisible: oc.input(z.strictObject({ visible: z.boolean() })).output(z.void()),
  chooseAvatar: oc.input(avatarSchema).output(chosenSchema),
  startStage: oc
    .input(z.strictObject({ avatarID, run: runSchema, leavesStageID: stageID.nullable() }))
    .output(tapSchema),
  leaveStage: oc.input(z.strictObject({ avatarID, stageID })).output(tapSchema),
  endRun: oc.input(avatarSchema).output(tapSchema),
  writeChoice: oc.input(choiceSchema).output(tapSchema),
  prepareGear: oc.input(gearSchema).output(readiedSchema),
  releaseGear: oc.input(gearSchema).output(savedSchema),
  setAfterDefeat: oc
    .input(z.strictObject({ afterDefeat: z.enum(['retry', 'stop']) }))
    .output(savedSchema),
  setAtBreak: oc.input(z.strictObject({ atBreak: z.enum(['go-on', 'wait']) })).output(savedSchema),
  signIn: oc.output(signedInSchema),
  signOut: oc
    .input(z.strictObject({ accountID: id, unsentFights: z.int().nonnegative() }))
    .output(signedOutSchema),
  sendAll: oc.output(z.strictObject({ kind: z.enum(['sent', 'no-answer']) })),
  askForNews: oc.output(z.void()),
  acknowledgeCloses: oc.input(seenClosesSchema).output(savedSchema),
  dismissNotice: oc.input(z.strictObject({ noticeID: id })).output(savedSchema),
  server: serverContract,
};
