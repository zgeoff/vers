import * as z from 'zod';

// zod probes `new Function('')` the first time it builds an object schema, and the window's policy
// reports the caught call as a violation; jitless skips the probe
z.config({ jitless: true });
