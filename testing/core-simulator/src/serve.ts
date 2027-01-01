import { parseBlastInput } from './blast/parse-blast-input';
import type { BlastInput } from './blast/types';

interface World<Step> {
  readonly seed: number;
  readonly parse: (value: unknown) => Step;
  readonly duringPlay?: ReadonlyArray<{ step: number; rules: ReadonlyArray<string> }>;
  readonly run: (step: Step) => Promise<unknown>;
  readonly read: () => Promise<unknown>;
  readonly write: (name: string, steps: ReadonlyArray<Step>) => Promise<unknown>;

  // plays worlds of its own, so this one stays as it was
  readonly blast: (input: BlastInput) => Promise<unknown>;
}

export function serve<Step>(world: World<Step>) {
  const steps: Array<Step> = [];
  let pending = Promise.resolve();

  const writeFile = async (name: string) => {
    const saved = await world.write(name, structuredClone(steps));

    return Response.json(saved);
  };

  const runBlastRequest = async (request: Request) => {
    let input: BlastInput;

    try {
      const body: unknown = await request.json();

      input = parseBlastInput(body);
    } catch {
      return new Response(null, { status: 400 });
    }

    const result = await world.blast(input);

    return Response.json(result);
  };

  const runRequest = async (request: Request) => {
    const pathname = new URL(request.url).pathname;

    if (request.method === 'GET') {
      if (pathname === '/steps') {
        return Response.json({ kind: 'online', seed: world.seed, steps });
      }

      if (pathname === '/player') {
        const player = await world.read();

        return Response.json(player);
      }
    }

    if (request.method !== 'POST' || !['/blast', '/saved', '/steps'].includes(pathname)) {
      return new Response(null, { status: 404 });
    }

    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
      return new Response(null, { status: 415 });
    }

    if (pathname === '/blast') {
      return runBlastRequest(request);
    }

    let step: Step;

    try {
      const input: unknown = await request.json();

      if (pathname === '/saved') {
        if (
          input === null ||
          typeof input !== 'object' ||
          !('name' in input) ||
          Object.keys(input).length !== 1 ||
          typeof input.name !== 'string' ||
          input.name.length > 80 ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(input.name)
        ) {
          return new Response(null, { status: 400 });
        }

        return await writeFile(input.name);
      }

      if (
        input !== null &&
        typeof input === 'object' &&
        'kind' in input &&
        input.kind === 'ship-update' &&
        'part' in input &&
        (input.part === 'rules' || input.part === 'content') &&
        Object.keys(input).length === 2
      ) {
        return Response.json(
          { kind: 'unavailable', part: input.part, step: input.part === 'content' ? 19 : 20 },
          { status: 409 },
        );
      }

      step = world.parse(input);
    } catch {
      return new Response(null, { status: 400 });
    }

    steps.push(structuredClone(step));

    const answer = await world.run(step);

    const latest = world.duringPlay?.at(-1);
    const duringPlay = latest?.step === steps.length ? [latest] : undefined;

    return Response.json({ steps: steps.length, answer, duringPlay });
  };

  return Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request, server) {
      if (
        request.headers.has('origin') ||
        request.headers.get('host') !== `127.0.0.1:${server.port}`
      ) {
        return new Response(null, { status: 403 });
      }

      // a blast answers once it ends, after Bun's own limit for an idle request
      server.timeout(request, 0);

      const previous = pending;
      const next = Promise.withResolvers<void>();

      pending = next.promise;

      await previous;

      try {
        return await runRequest(request);
      } finally {
        next.resolve();
      }
    },
    error: () => new Response(null, { status: 500 }),
  });
}
