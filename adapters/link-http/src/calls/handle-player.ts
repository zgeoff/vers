import { verifyCaller } from '@vers/caller';
import { z } from 'zod';
import { createPeerCall } from '../create-service-request';
import type { Boot } from '../types';

const name = z.enum(['createSignInNumber', 'deleteAvatar', 'takeDevice', 'listAvatars']);
const id = z.string().min(1);
const history = z.strictObject({ avatarID: id, historyID: id, afterID: id.nullable() });

const inputs = {
  createSignInNumber: z.tuple([]),
  listAvatars: z.tuple([]),
  deleteAvatar: z.tuple([z.strictObject({ avatarID: id, name: id })]),
  takeDevice: z.tuple([
    z.strictObject({
      deviceID: id,
      signInNumber: z.int().positive(),
      histories: z.array(history),
    }),
  ]),
};

const player = z.strictObject({ accountID: id, sessionID: id });
const featureCall = z.strictObject({ feature: id, name: id, avatarID: id, input: z.json() });

const featureReply = z.union([
  z.strictObject({ kind: z.literal('answered'), answer: z.json() }),
  z.strictObject({ kind: z.enum(['bad-input', 'no-such-avatar', 'no-such-call', 'unknown']) }),
]);

const featureHandler = z.function({
  input: [player, featureCall],
  output: z.promise(featureReply),
});

const featureCalls = z.object({ call: featureHandler });

const handler = z.function({
  input: z.tuple([player], z.unknown()),
  output: z.promise(z.unknown()),
});

export async function handlePlayer(boot: Boot, calls: unknown, path: string, request: Request) {
  const settings = boot.settings;

  const caller = await verifyCaller(request, {
    to: settings.service,
    publicKeys: settings.publicKeys,
    nowMs: boot.clock.now(),
  });

  if (caller.kind !== 'player') {
    return new Response(null, { status: 401 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const actor = { accountID: caller.accountID, sessionID: caller.sessionID };

  if (settings.service === 'features' && path === 'call') {
    const sent = z.tuple([featureCall]).safeParse(body);

    if (!sent.success) {
      return new Response(null, { status: 400 });
    }

    const answer = await featureCalls.parse(calls).call(actor, sent.data[0]);

    return Response.json(answer);
  }

  const parsed = name.safeParse(path);

  if (settings.service !== 'game' || !parsed.success) {
    return new Response(null, { status: 404 });
  }

  const call = parsed.data;
  const args = inputs[call].safeParse(body);

  if (!args.success) {
    return new Response(null, { status: 400 });
  }

  if (call !== 'listAvatars') {
    if (settings.urls['ACCOUNTS_URL'] === undefined) {
      return new Response(null, { status: 503 });
    }

    const readSession = createPeerCall(boot, 'accounts', 'readSession');

    const session = await readSession(caller.sessionID);

    if (session.kind === 'ended') {
      return new Response(null, { status: 401 });
    }

    if (session.kind !== 'live') {
      return new Response(null, { status: 503 });
    }
  }

  const handlers = z
    .object({
      players: z.object({
        [call]: handler,
      }),
    })
    .parse(calls);

  const result = await handlers.players[call]?.(actor, ...args.data);

  return Response.json(result);
}
