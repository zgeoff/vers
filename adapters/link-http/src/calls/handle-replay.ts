import { z } from 'zod';

const answer = z.union([
  z.strictObject({ kind: z.enum(['match', 'busy', 'stopped', 'unknown']) }),
  z.strictObject({ kind: z.literal('differs'), chain: z.string().min(1) }),
]);

const record = z.record(z.string(), z.unknown());

const step = z.union([
  z.strictObject({ result: z.string() }),
  z.strictObject({ refused: z.string() }),
]);

const chain = z.strictObject({
  input: z.strictObject({
    name: z.string().min(1),
    drafts: z.array(record),
    avatarID: z.string(),
    version: z.int(),
    mapSeed: z.int(),
    content: record,
    from: record,
    facts: z.array(record),
  }),
  result: z.array(step),
});

const args = z.tuple([
  z.strictObject({ hash: z.string().regex(/^[a-f0-9]{64}$/u), source: z.string() }),
  z.array(chain).min(1),
]);

const handlers = z.object({
  playChains: z.function({ input: args, output: z.promise(answer) }),
});

export function readChainsReply(value: unknown) {
  const parsed = answer.safeParse(value);

  return parsed.success ? parsed.data : ({ kind: 'unknown' } as const);
}

export async function handleReplay(calls: unknown, request: Request) {
  const body: unknown = await request.json().catch(() => null);

  const parsed = args.safeParse(body);

  if (!parsed.success) {
    return new Response(null, { status: 400 });
  }

  const reply = await handlers.parse(calls).playChains(...parsed.data);

  return Response.json(reply);
}
