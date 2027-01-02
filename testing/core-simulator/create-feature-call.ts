import type { TokenUse } from '@vers/caller';
import type { FeatureCall } from '@vers/feature-contract';
import { callWithYes } from '@vers/test-signer/call-with-yes';
import { readFeatureCall } from './src/calls/read-feature-call.ts';
import type { startServices } from './start-services';

export function createFeatureCall(
  services: Awaited<ReturnType<typeof startServices>>,
  ownID: string,
) {
  const peer = {
    clock: services.clock,
    origin: services.origin,
    send: services.send,
    createToken: (use: TokenUse) => services.signer.createToken(services.session, use),
  };

  return (feature: string, name: string, sent: FeatureCall['input'], avatarID = ownID) =>
    callWithYes(
      (input) => readFeatureCall(peer, { avatarID, feature, name, input }),
      (ask) => services.signYes(avatarID, feature, ask),
      sent,
    );
}
