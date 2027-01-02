import { YES_LASTS_MS } from '@vers/ledger-contract';
import type { Consent } from '@vers/ledger-contract';

// The player's yes in their own save. Nobody signs it, and the ledger still wants one for each
// batch, so its name only has to be new.
export function buildYes(avatarID: string, name: Uint8Array, nowMs: number): Consent {
  return { by: avatarID, untilMs: nowMs + YES_LASTS_MS, signature: name.toHex() };
}
