import { z } from 'zod';

// each rules version decides the shape of its content, so the workshop's core checks what's inside
export const contentSchema = z.looseObject({});
