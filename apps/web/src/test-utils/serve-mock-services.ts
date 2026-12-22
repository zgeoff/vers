import { RPCHandler } from '@orpc/server/fetch';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import { VerificationTypeSchema } from '@vers/contract-verification';
import type { MockContext } from '@vers/mock-services';
import { createDemoSeed, resolveServiceURL, resolveSessionContext } from '@vers/mock-services';
import { activityRouter } from '@vers/mock-services/activity';
import { avatarRouter } from '@vers/mock-services/avatar';
import {
  activeAvatarCollection,
  activityCollection,
  avatarCollection,
  userCollection,
  verificationCollection,
} from '@vers/mock-services/db';
import { emailRouter } from '@vers/mock-services/email';
import { keysRouter } from '@vers/mock-services/keys';
import { replayRouter } from '@vers/mock-services/replay';
import { sessionRouter } from '@vers/mock-services/session';
import { userRouter } from '@vers/mock-services/user';
import { verificationRouter } from '@vers/mock-services/verification';
import type { ServiceName } from '@vers/service-auth';

const HANDLER_OPTIONS = { errorStatuses: ERROR_STATUS_MAP };

const RPC_HANDLERS: Readonly<Record<ServiceName, RPCHandler<MockContext>>> = {
  activity: new RPCHandler(activityRouter, HANDLER_OPTIONS),
  avatar: new RPCHandler(avatarRouter, HANDLER_OPTIONS),
  email: new RPCHandler(emailRouter, HANDLER_OPTIONS),
  keys: new RPCHandler(keysRouter, HANDLER_OPTIONS),
  replay: new RPCHandler(replayRouter, HANDLER_OPTIONS),
  session: new RPCHandler(sessionRouter, HANDLER_OPTIONS),
  user: new RPCHandler(userRouter, HANDLER_OPTIONS),
  verification: new RPCHandler(verificationRouter, HANDLER_OPTIONS),
};

await createDemoSeed();

const SERVICES = [
  'activity',
  'avatar',
  'email',
  'keys',
  'replay',
  'session',
  'user',
  'verification',
] as const satisfies ReadonlyArray<ServiceName>;

for (const service of SERVICES) {
  const rpcHandler = RPC_HANDLERS[service];

  const url = new URL(resolveServiceURL(service));

  const handleRequest = async (request: Request): Promise<Response> => {
    const pathname = new URL(request.url).pathname;

    if (pathname === '/health') {
      return Response.json({ ok: true });
    }

    if (service === 'verification' && pathname === '/test/verification-code') {
      return serveVerificationCode(request);
    }

    if (service === 'activity' && pathname === '/test/live-run' && request.method === 'POST') {
      return serveLiveRun(request);
    }

    if (service === 'activity' && pathname === '/test/avatar-xp' && request.method === 'POST') {
      return serveAvatarXP(request);
    }

    if (service === 'activity' && pathname === '/test/activities') {
      return Response.json(
        activityCollection
          .all()
          .map((row) => ({ appendedHead: row.appendedHead, id: row.id, status: row.status })),
      );
    }

    if (service === 'activity' && pathname === '/test/activity' && request.method === 'GET') {
      return serveActivityStatus(request);
    }

    const handled = await rpcHandler.handle(request, {
      context: resolveSessionContext(request),
      prefix: '/rpc',
    });

    return handled.matched ? handled.response : new Response(null, { status: 404 });
  };

  Bun.serve({
    fetch: handleRequest,

    // never the wildcard interface: these routers accept unverified bearer subjects and expose
    // mutating procedures, so nothing beyond this host may reach them
    hostname: url.hostname,
    port: Number(url.port),
  });

  console.log(`mock ${service} listening on ${url.origin}`);
}

function serveVerificationCode(request: Request): Response {
  const searchParams = new URL(request.url).searchParams;

  const target = searchParams.get('target');
  const type = VerificationTypeSchema.safeParse(searchParams.get('type'));

  if (target === null || !type.success) {
    return new Response(null, { status: 400 });
  }

  const verification = verificationCollection.findFirst((query) =>
    query.where({ target, type: type.data }),
  );

  return verification === undefined
    ? new Response(null, { status: 404 })
    : Response.json({ code: verification.code });
}

async function serveLiveRun(request: Request): Promise<Response> {
  const email = new URL(request.url).searchParams.get('email');

  if (email === null) {
    return new Response(null, { status: 400 });
  }

  const user = userCollection.findFirst((query) => query.where({ email }));

  const activeAvatar =
    user === undefined
      ? undefined
      : activeAvatarCollection.findFirst((query) => query.where({ userID: user.id }));

  if (activeAvatar === undefined) {
    return new Response(null, { status: 404 });
  }

  // a run with no checkpoint yet, so the stream the device appends rebuilds from its start inputs
  const activity = await activityCollection.create({
    avatarID: activeAvatar.avatarID,
    scopeID: '0_0',
    startedAt: new Date(),
  });

  return Response.json({ activityID: activity.id });
}

// a settled XP the device has not folded makes the service refuse the device's next start as a
// build mismatch, as the real service does after a settlement the device never saw
async function serveAvatarXP(request: Request): Promise<Response> {
  const searchParams = new URL(request.url).searchParams;

  const email = searchParams.get('email');
  const xp = Number(searchParams.get('xp'));

  if (email === null || !Number.isInteger(xp) || xp < 0) {
    return new Response(null, { status: 400 });
  }

  const user = userCollection.findFirst((query) => query.where({ email }));

  const activeAvatar =
    user === undefined
      ? undefined
      : activeAvatarCollection.findFirst((query) => query.where({ userID: user.id }));

  const avatar =
    activeAvatar === undefined
      ? undefined
      : avatarCollection.findFirst((query) => query.where({ id: activeAvatar.avatarID }));

  if (avatar === undefined) {
    return new Response(null, { status: 404 });
  }

  await avatarCollection.update(avatar, {
    data(record) {
      record.xp = xp;
    },
  });

  return new Response(null, { status: 204 });
}

function serveActivityStatus(request: Request): Response {
  const activityID = new URL(request.url).searchParams.get('id');

  if (activityID === null) {
    return new Response(null, { status: 400 });
  }

  const activity = activityCollection.findFirst((query) => query.where({ id: activityID }));

  return activity === undefined
    ? new Response(null, { status: 404 })
    : Response.json({ appendedHead: activity.appendedHead, status: activity.status });
}
