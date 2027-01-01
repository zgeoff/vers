import { z } from 'zod';

const count = z.coerce.number().int().positive().default(1);

// how much a service plays at once: the game asks for this many fights, and replay has this many threads
export const workShape = { FIGHTS_AT_ONCE: count, THREADS: count };
