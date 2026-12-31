import { z } from 'zod';

export const slotSchema = z.enum(['weapon', 'body-armour']);
