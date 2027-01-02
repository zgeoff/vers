import { join } from 'node:path';
import { WringerError, local } from '@wringer/core';
import type { AnyDrivers, DriveContext, WringerBuilder } from '@wringer/core';
import { z } from 'zod';

const device = z.enum(['laptop', 'phone']).optional();
const saves = z.int().nonnegative();

const commands = {
  'open-tab': { device },
  'close-tab': { device },
  'sign-in': { device },
  'sign-out': { device },
  'start-fight': { device, place: z.int().nonnegative() },
  'leave-fight': { device },
  'go-on': { device },
  'end-run': { device },
  'set-at-break': { device, to: z.enum(['go-on', 'wait']) },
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
  'wait-for-pay': { device },
  'earn-pay': { device },
  wear: {
    device,
    slot: z.string().min(1),
    item: z.string().regex(/^(?:none|drop-\d{1,4})$/u),
  },
  blast: {
    runs: z.int().positive().optional(),
    minutes: z.number().positive().optional(),
    seed: z.int().nonnegative().optional(),
  },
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

const BLAST_LIMIT_MS = 10 * 60 * 60_000;
const portSchema = z.int().min(1).max(65_535);

const stepsSchema = z.strictObject({
  kind: z.enum(['offline', 'online']),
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
      launch: (ctx) => ({
        command: [
          process.execPath,
          join(import.meta.dir, '../../../../../testing/core-simulator/main.ts'),
        ],
        env: {
          VERS_BLAST_FOLDER: join(ctx.runDirectory, 'blast'),
          VERS_VERIFY_WORLD: process.env['VERS_VERIFY_WORLD'] ?? 'online',
        },
        ready: (line) =>
          line['event'] === 'listening' ? { port: String(portSchema.parse(line['port'])) } : null,
      }),
    })
    .check({
      name: 'world',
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
      timeoutMs: kind === 'blast' ? BLAST_LIMIT_MS : undefined,
      run: (input, ctx) => {
        const args: Record<string, unknown> = input;

        if (read) {
          const route = kind === 'read-player' ? 'player' : 'steps';

          return send(ctx, route);
        }

        if (kind === 'save-steps') {
          return send(ctx, 'saved', args);
        }

        if (kind === 'blast') {
          if ((args['runs'] === undefined) === (args['minutes'] === undefined)) {
            throw new WringerError('usage', { message: 'Give the blast --runs or --minutes.' });
          }

          return runBlast(ctx, args);
        }

        if ('device' in fields) {
          args['device'] ??= 'laptop';
        }

        if (kind === 'call') {
          args['sent'] = z.json().parse(JSON.parse(String(args['sent'])));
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

type Link = Pick<DriveContext, 'endpoints' | 'signal'>;

async function send(ctx: Link, route: 'blast' | 'player' | 'saved' | 'steps', body?: unknown) {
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

  if (response.status === 400) {
    const message = await response.text();

    throw new WringerError('usage', { message: message || 'The simulator refused the request.' });
  }

  if (!response.ok) {
    throw new Error(`Simulator returned ${response.status}`);
  }

  const data: unknown = await response.json();

  return z.json().parse(data);
}

const count = z.int().nonnegative();

const blastSchema = z.strictObject({
  runs: count,
  failed: count,
  never: z.array(z.string()),
  saved: z.array(z.string()),
  seed: count,
  online: count,
  offline: count,
});

async function runBlast(ctx: Link, input: object) {
  const answer = await send(ctx, 'blast', input);

  const result = blastSchema.parse(answer);

  return {
    runs: result.runs,
    failed: result.failed,
    never: result.never,
    saved: result.saved,
  };
}
