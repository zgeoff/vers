import { z } from 'zod';

export const refusalSchema = z.enum([
  'already-theirs',
  'cannot-trade',
  'craft-changed',
  'held',
  'hold-ended',
  'id-used',
  'key-used',
  'malformed',
  'no-consent',
  'no-such-craft',
  'no-such-hold',
  'no-such-party',
  'no-such-thing',
  'not-yours',
  'other-economy',
  'over-daily-limit',
  'terms-differ',
  'too-little',
  'too-much',
]);
