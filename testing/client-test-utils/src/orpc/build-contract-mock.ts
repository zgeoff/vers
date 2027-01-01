import type {
  ErrorMap,
  InferSchemaInput,
  InferSchemaOutput,
  ProcedureContract,
  RouterContract,
} from '@orpc/contract';
import type { AnyRouter, ORPCErrorConstructorMap } from '@orpc/server';
import { Procedure, implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import { buildPathProxy } from '@zgeoff/std';
import type { HttpHandler, HttpResponseResolver } from 'msw';
import { http } from 'msw';
import invariant from 'tiny-invariant';
import type { ServicePrefix } from './rpc-prefix';
import { RPC_PREFIX } from './rpc-prefix';
import { toRPCHTTPPath } from './to-rpc-http-path';

export interface MockProcedureHandlerArgs<
  TInput,
  TContext extends Record<string, unknown>,
  TErrorMap extends ErrorMap,
> {
  readonly context: TContext;
  readonly errors: ORPCErrorConstructorMap<TErrorMap>;
  readonly input: TInput;
  readonly path: ReadonlyArray<string>;
  readonly request: Request;
}

export type MockProcedureHandler<
  TInput,
  TOutput,
  TContext extends Record<string, unknown>,
  TErrorMap extends ErrorMap,
> =
  | TOutput
  | ((
      args: MockProcedureHandlerArgs<TInput, TContext, TErrorMap>,
    ) => Promise<Response | TOutput> | Response | TOutput);

export interface MockProcedureProxy<
  TInput,
  TOutput,
  TContext extends Record<string, unknown>,
  TErrorMap extends ErrorMap,
> {
  handler: (mock: MockProcedureHandler<TInput, TOutput, TContext, TErrorMap>) => HttpHandler;
}

type MockServiceProxyNode<TNode, TContext extends Record<string, unknown>> =
  TNode extends ProcedureContract<infer TInputSchema, infer TOutputSchema, infer TErrorMap>
    ? MockProcedureProxy<
        InferSchemaOutput<TInputSchema>,
        InferSchemaInput<TOutputSchema>,
        TContext,
        TErrorMap
      >
    : TNode extends RouterContract
      ? { [K in keyof TNode]: MockServiceProxyNode<TNode[K], TContext> }
      : never;

export type MockServiceProxy<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
> = MockServiceProxyNode<TContract, TContext>;

export interface MockServiceOptions<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
> {
  baseUrl: string;

  contract: TContract;

  prefix?: ServicePrefix;

  resolveContext: (request: Request) => TContext | Promise<TContext>;
}

interface UntypedMockServiceOptions {
  baseUrl: string;
  contract: RouterContract;
  prefix?: ServicePrefix;
  resolveContext: (request: Request) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

interface MockLeaf {
  readonly handler: (mock: unknown) => HttpHandler;
}

export function buildContractMock<
  TContract extends RouterContract,
  TContext extends Record<string, unknown>,
>(
  options: Readonly<MockServiceOptions<TContract, TContext>>,
): MockServiceProxy<TContract, TContext> {
  const untypedOptions: UntypedMockServiceOptions = options;

  return buildPathProxy<MockServiceProxy<TContract, TContext>, MockLeaf>((path) =>
    buildMockLeaf(untypedOptions, path),
  );
}

// the leaf has no prototype, so a procedure named like an Object method, such as `toString`,
// opens a node instead of reading the inherited method
function buildMockLeaf(
  options: Readonly<UntypedMockServiceOptions>,
  path: ReadonlyArray<string>,
): MockLeaf {
  const leaf: MockLeaf = {
    handler: (mock) => buildProcedureHandler(options, path, mock),
  };

  Reflect.setPrototypeOf(leaf, null);

  return leaf;
}

function buildProcedureHandler(
  options: Readonly<UntypedMockServiceOptions>,
  path: ReadonlyArray<string>,
  mock: unknown,
): HttpHandler {
  const url = `${options.baseUrl}${options.prefix ?? RPC_PREFIX}${toRPCHTTPPath(path)}`;

  return http.all(url, makeProcedureResolver(options, path, mock));
}

function makeProcedureResolver(
  options: Readonly<UntypedMockServiceOptions>,
  path: ReadonlyArray<string>,
  mock: unknown,
): HttpResponseResolver {
  return async (info) => {
    const context = await options.resolveContext(info.request);

    let rawResponse: Response | undefined;

    const leaf = buildMockProcedure({
      contract: options.contract,
      path,
      request: info.request,
      mock,
      onRawResponse: (output) => {
        rawResponse = output;
      },
    });

    const router = buildNestedRouter(path, leaf);

    const rpcHandler = new RPCHandler(router, { errorStatuses: ERROR_STATUS_MAP });

    const handled = await rpcHandler.handle(info.request, {
      context,
      prefix: options.prefix ?? RPC_PREFIX,
    });

    if (rawResponse) {
      return rawResponse;
    }

    return handled.matched ? handled.response : new Response(null, { status: 404 });
  };
}

interface BuildMockProcedureOptions {
  readonly contract: RouterContract;
  readonly path: ReadonlyArray<string>;
  readonly request: Request;
  readonly mock: unknown;
  readonly onRawResponse: (response: Response) => void;
}

function buildMockProcedure(options: BuildMockProcedureOptions): AnyRouter {
  const path = options.path;
  let parent: unknown;
  let node: unknown = implement(options.contract);

  for (const segment of [...path, 'handler']) {
    // an oRPC implementer node is a callable proxy, so a function is walkable as well as an object
    invariant(
      (typeof node === 'object' && node !== null) || typeof node === 'function',
      `buildContractMock: no contract node at ${path.join('.')}`,
    );

    parent = node;
    node = Reflect.get(node, segment);
  }

  invariant(typeof node === 'function', `buildContractMock: ${path.join('.')} is no procedure`);

  const procedure: unknown = Reflect.apply(node, parent, [
    makeMockProcedureHandler(options.request, options.mock, options.onRawResponse),
  ]);

  invariant(
    procedure instanceof Procedure,
    `buildContractMock: ${path.join('.')} built no procedure`,
  );

  return procedure;
}

interface ProcedureImplementerHandlerArgs {
  readonly context: Record<string, unknown>;
  readonly errors: unknown;
  readonly input: unknown;
  readonly path: ReadonlyArray<string>;
}

function makeMockProcedureHandler(
  request: Request,
  mock: unknown,
  onRawResponse: (response: Response) => void,
): (handlerOptions: ProcedureImplementerHandlerArgs) => Promise<unknown> {
  return async (handlerOptions) => {
    const output: unknown =
      typeof mock === 'function'
        ? await Reflect.apply(mock, undefined, [{ ...handlerOptions, request }])
        : mock;

    if (output instanceof Response) {
      onRawResponse(output);
      throw new Error('buildContractMock: handler returned a raw Response');
    }

    return output;
  };
}

function buildNestedRouter(path: ReadonlyArray<string>, leaf: AnyRouter): AnyRouter {
  return path.reduceRight<AnyRouter>((accumulator, segment) => ({ [segment]: accumulator }), leaf);
}
