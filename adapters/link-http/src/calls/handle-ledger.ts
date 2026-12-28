import { z } from 'zod';

const id = z.string().min(1);
const cursor = id.nullable();

const featureArgs = z.union([
  z.tuple([id, z.literal('submit'), z.unknown()]),
  z.tuple([id, z.literal('readHold'), id]),
  z.tuple([id, z.literal('listHolds'), cursor]),
  z.tuple([id, z.literal('readItems'), z.array(id)]),
]);

const avatarArgs = z.union([
  z.tuple([id, z.literal('readAccount')]),
  z.tuple([id, z.literal('listGear'), cursor]),
]);

const completionArgs = z.tuple([id, id, id]);
const call = z.function({ input: z.array(z.unknown()), output: z.promise(z.unknown()) });
const feature = z.object({ submit: call, readHold: call, listHolds: call, readItems: call });
const avatar = z.object({ readAccount: call, listGear: call });

const services = z.object({
  openLedger: z.function({ input: [id], output: feature }),
  openAvatarLedger: z.function({ input: [id], output: avatar }),
  readCompletion: call,
});

const game = z.object({ services });

export async function handleLedger(calls: unknown, path: string, request: Request) {
  const body: unknown = await request.json().catch(() => null);

  const handlers = game.parse(calls).services;

  if (path === 'readCompletion') {
    const args = completionArgs.safeParse(body);

    if (args.success) {
      const reply = await handlers.readCompletion(...args.data);

      return Response.json(reply);
    }
  }

  if (path === 'openLedger') {
    const args = featureArgs.safeParse(body);

    if (args.success) {
      const [name, method, input] = args.data;
      let ledger: z.infer<typeof feature>;

      try {
        ledger = handlers.openLedger(name);
      } catch (error) {
        if (!(error instanceof RangeError)) {
          throw error;
        }

        return new Response(null, { status: 400 });
      }

      const reply = await ledger[method](input);

      return Response.json(reply);
    }
  }

  if (path === 'openAvatarLedger') {
    const args = avatarArgs.safeParse(body);

    if (args.success) {
      const [avatarID, method, ...input] = args.data;

      const reply = await handlers.openAvatarLedger(avatarID)[method](...input);

      return Response.json(reply);
    }
  }

  return new Response(null, { status: 400 });
}
