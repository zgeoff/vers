import assert from 'node:assert/strict';
import { ORPCError } from '@orpc/client';
import type {
  AnyProcedureContract,
  AnySchema,
  RouterContract,
  RouterContractClient,
} from '@orpc/contract';
import { OpenAPIGenerator } from '@orpc/openapi';
import { walkProcedureContractsSync } from '@orpc/server';
import { ZodToJsonSchemaConverter } from '@orpc/zod';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import { buildRPCTestClient } from './build-rpc-test-client';

export interface ConformanceCaseApp {
  readonly handle: (request: Request) => Promise<Response> | Response;
}

export interface ConformanceCase {
  run: (app: ConformanceCaseApp) => Promise<void>;

  title: string;
}

type ConformanceHeaders = Readonly<Record<string, string>>;

interface CollectConformanceCasesOptions {
  readonly anonymousHeaders: ConformanceHeaders;

  readonly authedSamples?: Readonly<Record<string, unknown>>;

  readonly rpcPrefix?: string;
}

export function collectConformanceCases(
  contract: RouterContract,
  options: CollectConformanceCasesOptions,
): Array<ConformanceCase> {
  const rpcPrefix = options.rpcPrefix ?? '/rpc';
  const cases: Array<ConformanceCase> = [];

  for (const entry of collectContractProcedures(contract)) {
    const malformedCase = buildMalformedInputCase(entry, rpcPrefix, options.anonymousHeaders);

    if (malformedCase) {
      cases.push(malformedCase);
    }

    const anonymousCase = buildAnonymousRejectionCase(entry, rpcPrefix, options);

    if (anonymousCase) {
      cases.push(anonymousCase);
    }
  }

  cases.push(buildOpenAPIGenerationCase(contract));

  return cases;
}

interface ContractProcedureEntry {
  readonly definition: AnyProcedureContract['~orpc'];
  readonly dotPath: string;
}

function collectContractProcedures(contract: RouterContract): Array<ContractProcedureEntry> {
  const entries: Array<ContractProcedureEntry> = [];

  walkProcedureContractsSync(contract, (procedure, path) => {
    entries.push({ definition: procedure['~orpc'], dotPath: path.join('.') });
  });

  return entries;
}

function buildMalformedInputCase(
  entry: ContractProcedureEntry,
  rpcPrefix: string,
  anonymousHeaders: ConformanceHeaders,
): ConformanceCase | undefined {
  const inputSchema = entry.definition.inputSchemas?.[0];

  if (!inputSchema) {
    return undefined;
  }

  const probe = findRejectingProbe(inputSchema);

  if (probe === undefined) {
    return undefined;
  }

  return {
    run: async (app) => {
      const client = buildConformanceClient(app, rpcPrefix, anonymousHeaders);
      const call = makeProcedureCall(client, entry.dotPath);

      const error = await runRejectingCall(() => call(probe));

      assert.equal(error.code, 'BAD_REQUEST');
    },
    title: `it rejects malformed input on ${entry.dotPath}`,
  };
}

const PROBE_VALUES: ReadonlyArray<unknown> = [12_345, null, 'invalid', []];

function findRejectingProbe(schema: AnySchema): unknown {
  for (const probe of PROBE_VALUES) {
    const result = schema['~standard'].validate(probe);

    assert.ok(!(result instanceof Promise), 'conformance probing requires a synchronous schema');

    if (result.issues) {
      return probe;
    }
  }

  return undefined;
}

function buildConformanceClient(
  app: ConformanceCaseApp,
  rpcPrefix: string,
  headers: ConformanceHeaders,
): RouterContractClient<RouterContract> {
  return buildRPCTestClient<RouterContract>(app, {
    headers,
    url: `http://conformance.test${rpcPrefix}`,
  });
}

function makeProcedureCall(
  client: RouterContractClient<RouterContract>,
  dotPath: string,
): (input: unknown) => Promise<unknown> {
  let current: unknown = client;

  for (const segment of dotPath.split('.')) {
    // an oRPC client node is a callable proxy, so a function is walkable as well as an object
    assert.ok(
      (typeof current === 'object' && current !== null) || typeof current === 'function',
      `expected ${dotPath} to walk through client nodes, but "${segment}" has no parent node`,
    );

    current = Reflect.get(current, segment);
  }

  assert.ok(typeof current === 'function', `expected ${dotPath} to resolve to a procedure`);

  const procedure = current;

  return async (input) => {
    const output: unknown = await Reflect.apply(procedure, undefined, [input]);

    return output;
  };
}

async function runRejectingCall(call: () => Promise<unknown>): Promise<ORPCError<string, unknown>> {
  try {
    await call();
  } catch (error) {
    assert.ok(error instanceof ORPCError, `expected an ORPCError, got ${String(error)}`);

    return error;
  }

  throw new Error('expected the call to throw, but it resolved');
}

function buildAnonymousRejectionCase(
  entry: ContractProcedureEntry,
  rpcPrefix: string,
  options: CollectConformanceCasesOptions,
): ConformanceCase | undefined {
  const declaresUnauthorized = 'UNAUTHORIZED' in entry.definition.errorMap;
  const sample = options.authedSamples?.[entry.dotPath];

  if (!declaresUnauthorized || sample === undefined) {
    return undefined;
  }

  return {
    run: async (app) => {
      const client = buildConformanceClient(app, rpcPrefix, options.anonymousHeaders);
      const call = makeProcedureCall(client, entry.dotPath);

      const error = await runRejectingCall(() => call(sample));

      assert.equal(error.code, 'UNAUTHORIZED');

      const data = error.data;

      assert.ok(typeof data === 'object' && data !== null && 'reason' in data);
      assert.equal(data.reason, 'missing-session');
    },
    title: `it rejects an anonymous call to ${entry.dotPath} with UNAUTHORIZED`,
  };
}

function buildOpenAPIGenerationCase(contract: RouterContract): ConformanceCase {
  return {
    run: async () => {
      const generator = new OpenAPIGenerator({
        converters: [new ZodToJsonSchemaConverter()],
      });

      const document = await generator.generate(contract, {
        base: { info: { title: 'conformance', version: '0.0.0' } },
        errorStatuses: ERROR_STATUS_MAP,
        version: '3.1.1',
      });

      assert.ok(document.openapi, 'expected the generated document to declare an openapi version');

      assert.ok(
        Object.keys(document.paths ?? {}).length > 0,
        'expected the generated document to declare at least one path',
      );
    },
    title: 'it generates an OpenAPI document from the contract',
  };
}
