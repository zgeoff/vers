import type { TokenUse } from '@vers/caller';
import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import { callWithYes } from '@vers/test-signer/call-with-yes';
import { readFeatureCall } from './src/calls/read-feature-call.ts';
import type { startServices } from './start-services';

// Calls any feature for the avatar, and agrees to whatever the call asks.
export function createFeatureCall(
  services: Awaited<ReturnType<typeof startServices>>,
  avatarID: string,
  connected: () => boolean,
) {
  const peer = {
    clock: services.clock,
    origin: services.origin,
    send: services.send,
    createToken: (use: TokenUse) => services.signer.createToken(services.session, use),
  };

  return (
    feature: string,
    name: string,
    sent: FeatureCall['input'],
  ): Promise<FeatureAnswer | { kind: 'no-answer' }> => {
    if (!connected()) {
      return Promise.resolve({ kind: 'no-answer' });
    }

    return callWithYes(
      (input) => readFeatureCall(peer, { avatarID, feature, name, input }),
      (ask) => services.signYes(avatarID, feature, ask),
      sent,
    );
  };
}
