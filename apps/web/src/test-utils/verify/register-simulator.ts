import { join } from 'node:path';
import { WringerError, local } from '@wringer/core';
import type { AnyDrivers, DriveContext, WringerBuilder } from '@wringer/core';
import { z } from 'zod';

const device = z.literal('laptop').optional();
const saves = z.int().nonnegative();

// what a call sends, which the feature's own contract checks
const sentSchema = z.record(z.string(), z.json());

const commands = {
  'open-tab': { device },
  'close-tab': { device },
  'start-fight': { device, place: z.int().nonnegative() },
  'leave-fight': { device },
  call: {
    device,
    feature: z.string().min(1),
    name: z.string().min(1),
    sent: z.string(),
  },
  'set-connection': { device, to: z.enum(['on', 'off']) },
  'pass-time': {
    minutes: z
      .int()
      .positive()
      .max(Math.floor(Number.MAX_SAFE_INTEGER / 60_000)),
  },
  settle: {},
  'read-player': {},
  'read-steps': {},
  'save-steps': {
    name: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
      .max(80),
  },
  'lose-reply': {},
  'delay-reply': {},
  'ship-update': { part: z.enum(['content', 'rules']) },
  'kill-tab': { device, afterSaves: saves },
  'kill-service': {
    service: z.enum(['features', 'game', 'keys', 'replay']),
    afterSaves: saves,
  },
};

const portSchema = z.int().min(1).max(65_535);

const stepsSchema = z.strictObject({
  kind: z.literal('online'),
  seed: z.int(),
  steps: z.array(z.json()),
});

export function registerSimulator<D extends AnyDrivers>(builder: WringerBuilder<D>) {
  let registry = builder
    .target('simulator', {
      mode: 'launch',
      access: 'read-write',
      evidence: 'local',
      host: local(),
      launch: () => ({
        command: [
          process.execPath,
          join(import.meta.dir, '../../../../../testing/core-simulator/create-world.ts'),
        ],
        ready: (line) =>
          line['event'] === 'listening' ? { port: String(portSchema.parse(line['port'])) } : null,
      }),
    })
    .check({
      name: 'online-world',
      targets: ['simulator'],
      input: z.strictObject({}),
      data: stepsSchema,
      timeoutMs: 5000,
      run: async (_, ctx) => {
        const steps = await send(ctx, 'steps');

        return stepsSchema.parse(steps);
      },
    });

  for (const [kind, fields] of Object.entries(commands)) {
    const read = kind === 'read-player' || kind === 'read-steps';

    registry = registry.command({
      path: ['simulator', kind],
      summary: kind.replaceAll('-', ' '),
      targets: ['simulator'],
      effect: read ? 'read' : 'write',
      args: z.strictObject(fields),
      data: z.json(),
      run: (input, ctx) => {
        const args: Record<string, unknown> = input;

        if (read) {
          const route = kind === 'read-player' ? 'player' : 'steps';

          return send(ctx, route);
        }

        if (kind === 'save-steps') {
          return send(ctx, 'saved', args);
        }

        if ('device' in fields) {
          args['device'] ??= 'laptop';
        }

        if (kind === 'call') {
          args['sent'] = sentSchema.parse(JSON.parse(String(args['sent'])));
        }

        if (kind === 'pass-time') {
          const elapsedMs = Number(args['minutes']) * 60_000;

          return send(ctx, 'steps', { kind, ms: elapsedMs });
        }

        return send(ctx, 'steps', { kind, ...args });
      },
    });
  }

  return registry;
}

async function send(
  ctx: Pick<DriveContext, 'endpoints' | 'signal'>,
  route: 'player' | 'steps' | 'saved',
  body?: unknown,
) {
  const port = portSchema.parse(Number(ctx.endpoints['port']));

  const response = await fetch(`http://127.0.0.1:${port}/${route}`, {
    redirect: 'error',
    signal: ctx.signal,
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });

  if (response.status === 409) {
    const bodyValue: unknown = await response.json();

    const reason = z
      .object({ kind: z.literal('unavailable'), part: z.enum(['content', 'rules']), step: z.int() })
      .parse(bodyValue);

    throw new WringerError('usage', {
      message: `Simulator ${reason.part} updates are unavailable until step ${reason.step}.`,
    });
  }

  if (!response.ok) {
    throw new Error(`Simulator returned ${response.status}`);
  }

  const data: unknown = await response.json();

  return z.json().parse(data);
}
