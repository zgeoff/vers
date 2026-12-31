import assert from 'node:assert/strict';
import type { TokenUse } from '@vers/caller';
import type { FeatureCall } from '@vers/feature-contract';
import { contract } from '@vers/shop-contract';
import { z } from 'zod';
import { readFeatureCall } from './src/calls/read-feature-call.ts';
import type { startServices } from './start-services';

type Json = FeatureCall['input'];

interface ShopOptions {
  loseReply?: boolean;
}

const doneAnswer = z.object({ kind: z.literal('done') });
const doneReply = z.object({ json: z.object({ answer: doneAnswer }) });

export function createShopCall(
  services: Awaited<ReturnType<typeof startServices>>,
  id: string,
  connected: () => boolean,
) {
  const peer = {
    clock: services.clock,
    origin: services.origin,
    send: services.send,
    createToken: (use: TokenUse) => services.signer.createToken(services.session, use),
  };

  const dropReply = async (request: Request) => {
    const reply = await services.send(request);
    const answered: unknown = await reply.clone().json();

    if (!doneReply.safeParse(answered).success) {
      return reply;
    }

    throw new Error('The reply was lost');
  };

  return async (
    name: 'listOffers' | 'sell',
    sent: { itemID: string } | { afterID: string | null },
    options: ShopOptions = {},
  ) => {
    if (!connected()) {
      return { kind: 'no-answer' as const };
    }

    const call = async (input: Json) => {
      const result = await readFeatureCall(peer, { avatarID: id, feature: 'shop', name, input });

      assert.ok(result.kind === 'answered');

      return result.answer;
    };

    const schema = contract[name]['~orpc'].outputSchemas?.[0];

    assert.ok(schema);

    const validated = async (input: Json) => {
      const response = await call(input);
      const result = await schema['~standard'].validate(response);

      assert.ok(!result.issues);

      const answer: unknown = result.value;

      return answer;
    };

    if (name === 'listOffers') {
      const offer = z.object({ itemID: z.string(), base: z.string(), price: z.number() });

      const offers = await validated(sent);

      return z.object({ offers: z.array(offer), nextID: z.string().nullable() }).parse(offers);
    }

    assert.ok('itemID' in sent);

    const itemID = sent.itemID;
    const askSchema = z.object({ key: z.string(), moves: z.array(z.json()) });

    const sell = async (input: Json) => {
      const value = await validated(input);

      const result = z.looseObject({ kind: z.string() }).parse(value);

      if (result.kind !== 'needs-yes') {
        return result;
      }

      return z.object({ kind: z.literal('needs-yes'), ask: askSchema }).parse(value);
    };

    const answer = await sell({ itemID, yes: null });

    if (answer.kind !== 'needs-yes') {
      return answer;
    }

    const ask = z.object({ key: z.string(), moves: z.array(z.json()) }).parse(answer.ask);

    const signed = await services.signer.signYes(services.session, {
      by: id,
      feature: 'shop',
      key: ask.key,
      moves: ask.moves,
    });

    assert.equal(signed.kind, 'signed');

    services.approvals.set(
      signed.consent.signature,
      structuredClone({ ...ask, yes: signed.consent }),
    );

    const signedSale = { itemID, yes: signed.consent };

    if (options.loseReply !== true) {
      return sell(signedSale);
    }

    const lost = readFeatureCall(
      { ...peer, send: dropReply },
      { avatarID: id, feature: 'shop', name, input: signedSale },
    );

    await assert.rejects(lost, { message: 'the call got no-answer' });

    return { kind: 'no-answer' as const };
  };
}
