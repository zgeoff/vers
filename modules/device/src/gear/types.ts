import type { DeviceCalls, DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import type { WearFact } from '@vers/rules';

// The device asks for a right, wears the item, takes it off, and then returns the right. It keeps a
// returned one as long as the play from before, because a restored game can have the right back.
export interface SavedRight {
  readonly rightID: string;
  readonly itemID: string;
  readonly state: 'asked' | 'ready' | 'retired' | 'returned' | 'returning';

  // the hash of its fact, by which an entry names it. Null until the game answers
  readonly hash: string | null;

  // no link after this one uses the right. Null until the item comes off
  readonly lastPosition: number | null;
}

export type RightChange =
  | { readonly kind: 'ask'; readonly itemID: string }
  | { readonly kind: 'answer'; readonly fact: WearFact }
  | { readonly kind: 'drop' | 'finish' | 'retire' | 'return'; readonly rightID: string };

// the rights that a choice takes into use and puts out of it
export interface RightUses {
  readonly usedIDs: ReadonlyArray<string>;
  readonly retiredIDs: ReadonlyArray<string>;
}

export type ChoiceTap = DeviceInputs['writeChoice'];

export type GearAnswer = DeviceOutputs['prepareGear'];

// prepareGear readies an item to be put on later, with no connection. releaseGear gives back one
// that was readied and isn't worn
export type GearCalls = Pick<DeviceCalls, 'prepareGear' | 'releaseGear' | 'writeChoice'>;
