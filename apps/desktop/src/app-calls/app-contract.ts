import { eventIterator, oc } from '@orpc/contract';
import { productEventSchema } from '@vers/product-events';
import { z } from 'zod';

const stateSchema = z.strictObject({
  // why a completely offline game can't play here
  trouble: z.enum(['failed', 'newer', 'other-tab', 'silent']).nullable(),

  // another one after each sign-in, and null while nobody is signed in
  signInID: z.string().nullable(),

  // a newer build of the app is here, ready to install
  hasUpdate: z.boolean(),
});

const saveLoadSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('loaded') }),
  z.strictObject({
    kind: z.literal('refused'),
    why: z.enum(['cannot-open', 'damaged', 'newer', 'no-room', 'not-a-save']),
  }),
]);

// What the page asks the program beside the device's calls. A browser's page does these itself.
export const appContract = {
  readSettings: oc.output(z.record(z.string(), z.string())),

  // null removes it
  writeSetting: oc.input(z.strictObject({ key: z.string(), value: z.string().nullable() })),

  // the state now, and again after each change
  watch: oc.output(eventIterator(stateSchema)),

  // Opens the page of the site in the system's browser. False when the site gives no answer.
  signIn: oc.output(z.boolean()),
  openAccount: oc.output(z.boolean()),

  // false when the session goes on
  endSession: oc.input(z.strictObject({ accountID: z.string() })).output(z.boolean()),

  // writes the save to the player's downloads, and shows it there. False when no file was made
  downloadSave: oc.output(z.boolean()),
  loadSave: oc.input(z.instanceof(Blob)).output(saveLoadSchema),

  // The next page that connects comes from the newer build. False when there is none.
  installUpdate: oc.output(z.boolean()),

  // the connection is back
  wake: oc,
  recordEvent: oc.input(productEventSchema),
  recordFault: oc.input(z.strictObject({ message: z.string(), stack: z.string().nullable() })),
};

export type AppState = z.infer<typeof stateSchema>;
