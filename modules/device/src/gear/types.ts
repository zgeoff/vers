import type { ChooseSkillBody, WearBody, WearFact } from '@vers/rules';
import type { StoreAnswer, TapAnswer } from '../types';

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

export type ChoiceTap = { readonly avatarID: string } & (
  | { readonly kind: 'wear'; readonly body: WearBody }
  | { readonly kind: 'choose-skill'; readonly body: ChooseSkillBody }
);

interface GearTap {
  readonly avatarID: string;
  readonly itemID: string;
}

export type GearAnswer = { readonly kind: 'ready' } | Exclude<TapAnswer, { kind: 'written' }>;

export interface GearCalls {
  readonly writeChoice: (tap: ChoiceTap) => Promise<TapAnswer>;

  // readies an item to be put on later, with no connection
  readonly prepareGear: (tap: GearTap) => Promise<GearAnswer>;

  // gives back an item that was readied and isn't worn
  readonly releaseGear: (tap: GearTap) => Promise<StoreAnswer>;
}
