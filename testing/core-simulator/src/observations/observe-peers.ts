import type { FightToReplay, Proof } from '@vers/play/contract';
import { z } from 'zod';
import type { Controls } from '../../start-world';
import { isOverdue } from '../calls/is-overdue';

type Send = (request: Request) => Promise<Response>;

const inputSchema = z.object({
  entry: z.object({ role: z.string(), id: z.string() }),
  settled: z.object({ xp: z.int() }),
});

const fightCall = z.object({ json: inputSchema });
const needs = z.object({ name: z.string(), grantID: z.string() }).nullable();
const record = z.object({ key: z.json(), value: z.json() });
const figure = z.object({ name: z.string(), subject: z.string(), amount: z.int() });
const count = z.object({ name: z.string(), amount: z.int() });
const item = z.looseObject({ id: z.string() });

const drop = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('item'), item, needs }),
  z.object({ kind: z.literal('count'), count, needs }),
]);

const state = z.object({
  entryID: z.string().nullable(),
  avatarID: z.string(),
  xp: z.int(),
  records: z.array(record),
});

const proved = z.object({
  kind: z.literal('proved'),
  state,
  figures: z.array(figure),
  drops: z.array(drop),
});

const proofReply = z.object({ json: proved });
const kindReply = z.object({ json: z.object({ kind: z.string() }) });
const stageKeyCall = z.object({ json: z.object({ closingEntryID: z.string() }) });

export function observePeers(controls: Controls, now: () => number) {
  const proofs = new Map<
    string,
    { proof: z.infer<typeof proved>; priorXP: number; role: string }
  >();

  const receive =
    (service: string, handle: Send): Send =>
    async (request) => {
      const path = new URL(request.url).pathname;

      let id: string | undefined;

      if (service === 'keys' && path === '/services/readStageKey') {
        const body: unknown = await request.clone().json();

        id = stageKeyCall.parse(body).json.closingEntryID;
      } else if (service === 'replay' && path === '/services/play') {
        const body: unknown = await request.clone().json();

        const input = fightCall.parse(body).json;

        if (input.entry.role === 'closes') {
          id = input.entry.id;
        }
      }

      const response = await handle(request);

      if (response.status === 401 && isOverdue(request, now())) {
        return new Response(null, { status: 503 });
      }

      if (id !== undefined && response.ok && (service === 'keys' || service === 'replay')) {
        const body: unknown = await response.clone().json();

        await controls.beforeCloseReply?.(service, id, kindReply.parse(body).json.kind);
      }

      return response;
    };

  const send =
    (dispatch: Send, active: () => boolean): Send =>
    async (request) => {
      if (new URL(request.url).pathname !== '/services/play') {
        return dispatch(request);
      }

      const body: unknown = await request.clone().json();

      const input = fightCall.parse(body).json;

      const play = async () => {
        const response = await dispatch(request);

        if (response.ok) {
          const value: unknown = await response.clone().json();

          const reply = proofReply.safeParse(value);

          if (active() && reply.success) {
            proofs.set(input.entry.id, {
              proof: reply.data.json,
              priorXP: input.settled.xp,
              role: input.entry.role,
            });
          }
        }

        return response;
      };

      const result = controls.replay ? await controls.replay(input, play) : await play();

      return result instanceof Response ? result : Response.json({ json: result });
    };

  // keeps a proof that reached the game with no service behind it
  const recordProof = (fight: FightToReplay, proof: Proof) => {
    const checked = proved.safeParse(proof);

    if (checked.success) {
      proofs.set(fight.entry.id, {
        proof: checked.data,
        priorXP: fight.settled.xp,
        role: fight.entry.role,
      });
    }
  };

  return { send, receive, recordProof, proofs };
}
