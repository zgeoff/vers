# Service Contracts

Every service exposes its API through a contract package: a standalone declaration of the service's
operations that holds no implementation. The service implements the contract; every caller
constructs a typed client from it, and neither imports the other. A contract describes what a caller
can receive, never what the service emits internally.

## Contract-first

A contract package declares, for one service, every operation it exposes: route, input/output
schemas, and the errors a caller can receive. It contains no service implementation. Both sides
derive from it. The service implements it through oRPC's `implement()`, so an implementation that
drifts from the declaration fails typecheck. Clients construct a fully typed client from the
contract alone, without importing service code. The dependency is inverted: service and callers both
depend on the contract, neither on each other.

## The packages

| Package                    | Folder                         | Depended on by                                                      |
| -------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| `@vers/contract-<service>` | `contracts/<service>`          | that service, its callers, and any contract that reuses its schemas |
| `@vers/accounts-contract`  | `libs/accounts-contract`       | the accounts service, its callers                                   |
| `@vers/contract-base`      | `libs/contract-base`           | contract packages, the service runtime, and every client            |
| `@vers/service-runtime`    | `libs/service/service-runtime` | the original game's services, and scripts                           |

A `@vers/contract-<service>` package holds one service's API declaration. `@vers/accounts-contract`
holds the accounts service's declaration, grouped into `user`, `session`, `verification`, `email`
and `qa`. `@vers/contract-base` holds the standard error set, the base route builders every contract
shares, the HTTP status of each error code, and the RPC link every HTTP client uses. The service
runtime (`@vers/service-runtime`) holds the Elysia app that each of the original game's services
composes.

Why one contract package per service rather than a single `@vers/contracts` with subpath exports:

- **Precise affected detection.** The task graph invalidates work at package granularity. With one
  shared package, every contract edit would re-run CI for every service; per-service packages re-run
  only the true consumers.
- **Coupling stays visible.** Inside one package, a contract borrowing another service's schema is
  an innocuous relative import that nothing flags. Across packages, it is an explicit dependency
  edit in `package.json`, reviewable, and the dependency graph stays honest.
- **Ownership is crisp.** "A service owns its API" maps one-to-one to "a service's PR owns its
  contract package."

## Anatomy of a contract package

Contract packages are private, unversioned, and unbuilt: `exports` points straight at TypeScript
source.

```json
{
  "name": "@vers/contract-avatar",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "dependencies": { "@orpc/openapi": "…", "@vers/contract-base": "workspace:*", "zod": "…" }
}
```

No build step, no `.d.ts` emit, no version drift: consumers typecheck against the live source, so an
incompatible type change fails the consumer's typecheck in the same commit that made it.

Each procedure is a declaration chain of route, schemas, and errors:

```ts
getCurrentUser: authedRoute
  .meta(
    openapi({
      method: 'GET',
      path: '/users/me',
      summary: 'Get the currently authenticated user',
    }),
  )
  .input(z.object({}))
  .output(UserDataSchema),
```

`authedRoute` comes from `@vers/contract-base`: it is the plain `oc` builder with the standard error
set pre-declared, so every authenticated procedure shares one error vocabulary without re-declaring
it. Procedure-specific errors (`NOT_FOUND`, `CONFLICT`, …) are declared in the contract that owns
them. Entity schemas live in the contract package that owns the entity, not in a shared types
package, even at some duplication cost: a shared types package would couple services through the
back door. A contract that needs another service's schema imports it from the owning contract, as a
dependency in its `package.json`.

Schemas are zod schemas, so every contract depends on `zod`. It is referenced through the workspace
catalog (`catalog:`) like every external dependency, and the catalog resolves it to zod 4.

## The service side

The service implements the contract through oRPC's `implement()`:

```ts
const os = implement(userContract).$context<ServiceContext>();

const getCurrentUser = os.getCurrentUser.handler(({ context, errors }) => {
  if (context.actingUserID === null) {
    throw errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }
  // …
});
```

Every handler is typechecked against its declaration: inputs, outputs, and error payloads. The
accounts service starts as [the new game's services](../../design/avatar-chain/services.md) do, and
answers at `/services`, under
[the callers' token](../../design/avatar-chain/service-calls.md#checking-the-caller). The rest of
this section covers the original game's services. Each mounts its oRPC router on Elysia at `/rpc`,
where the web service and the other original services call it over the oRPC RPC protocol.

The service runtime wraps the handlers. One `createService(...)` call composes its Elysia plugins:
env validation, service-to-service (s2s) token verification ahead of the handler, health checks,
trace-context propagation, and optional Sentry and OpenTelemetry wiring. A new service is a contract
package, handlers, and one `createService` call.

The same call owns the service's lifecycle. The service acquires its resources, such as a database
pool or a job queue, in one step, and the runtime disposes them in reverse order when the service
stops. Serving starts the listener, runs the service's boot work without delaying the listener, and
handles both SIGINT, which Fly sends to stop a machine, and SIGTERM, which a container runtime
sends. On either signal the runtime stops taking requests, waits for the requests and the boot work
in flight, disposes the resources, flushes error reports, and exits 0, or 1 when a resource fails to
stop.

## The client side

Type each client with a single annotation against the contract:

```ts
export const avatarClient: RouterContractClient<typeof avatarContract, ServiceLinkContext> =
  createORPCClient(buildServiceLink('avatar', avatarContract));
```

In app-web, the clients of the original game's services are isomorphic (`buildServiceLink` and
`buildProxyServiceLink`). On the server the link mints a short-lived s2s token for the target
service and attaches it ([auth](./auth.md#service-to-service-tokens)). Every attempt the server link
makes is bounded, and a GET or HEAD procedure is resent once. Services are not reachable outside the
private mesh ([overview](../overview.md)), so in the browser the link routes through the app's
same-origin `/api/rpc/$service` proxy, and the session cookie rides along.

The accounts client runs on the web server alone. It signs
[the callers' token](../../design/avatar-chain/service-calls.md#checking-the-caller), and sends each
call once.

The proxy mints its token for whichever browser calls it, and a service uses that token to
authenticate the call. The proxy therefore forwards only the services that browser code calls, and
answers a call to any other service with a 404. Credential, session, and verification procedures
stay reachable only from the edge's server functions, which run their own checks first. The accounts
service's QA procedures stay reachable only from the edge's
[QA seeding route](./auth.md#qa-seeding-route).

## Errors and the trust boundary

Authentication fails in two classes, kept deliberately separate, and only one is a contract error.

- **Procedures that require a session reject missing or expired sessions.** The caller can sign in
  again. The procedures return `UNAUTHORIZED` with a typed `data.reason` of `missing-session`,
  declared once in `@vers/contract-base`.
- **A bad s2s token is not.** Services accept only a short-lived token from a registered issuer,
  naming the acting user when the call has one ([auth](./auth.md#service-to-service-tokens)). A
  token that fails verification means something is misconfigured or someone is probing, never
  something a browser user can fix. The service runtime rejects it with a plain 401 before any
  handler runs, and the edge proxy passes that status through. The runtime rejects a token that
  verifies but names an issuer the service does not accept with a plain 403 on the same terms
  ([auth](./auth.md)).

Services never use cookies ([auth](./auth.md)). Identity reaches a handler as the verified token's
claims:

```ts
interface ServiceContext {
  actingSessionID: null | string;
  actingUserID: null | string; // null = verified anonymous call
  issuer: TokenIssuer;
  logger: Logger; // a LogTape logger
  scope: TokenScope | null;
  traceID: string;
}
```

`actingUserID`, `actingSessionID`, `issuer`, and `scope` come from the verified token. `issuer`
names the service that minted the token. `logger` and `traceID` are the runtime's per-request
infrastructure.

The proxy forwards permitted RPCs anonymously after ordinary expiry. Services throw only
`missing-session`, as defense in depth when a caller reaches an authed procedure without an acting
user. The shared enum is caller-facing vocabulary, not an inventory of who throws what.

`FORBIDDEN` is declared with an empty `data` payload: the QA seeding scope needs no fields, and any
fields a permission model needs arrive additively.

## Change discipline

Contracts are unversioned, so the rule is **additive-first**: new procedures, new optional fields,
and new error variants are preferred. A breaking change is permitted only when every consumer is
fixed in the same commit. Because consumers typecheck against contract source, CI catches
incompatible types. There is no deprecation window to manage and no version matrix; the monorepo is
the compatibility mechanism.

## Testing

Two layers cover a contract, per the repo's mock-free testing rules:

- **Conformance** (generic, per contract). `collectConformanceCases` (`@vers/test-utils`) walks a
  contract and collects applicable mechanical cases to run in-process against the service's real
  request handler, with no network and no mocks. The service rejects malformed input with
  `BAD_REQUEST` and rejects sampled anonymous calls that require a session with
  `UNAUTHORIZED { reason: 'missing-session' }`, and one case generates an OpenAPI document from the
  contract. The generator takes `ERROR_STATUS_MAP`, because oRPC documents a code outside its own
  set as a 400 without it.
- **Behavioural** (hand-written, per service): what the service actually does, with test data
  declared inline.

## Known gotchas

- Any package consuming a contract-typed client needs `@orpc/contract` as a **direct** dependency
  (for `RouterContractClient`). Under strict dependency isolation the failure mode is a type-error
  cascade, not a missing-module error.
- Elysia mounts for oRPC handlers need `{ parse: 'none' }`, or Elysia's body parser consumes the
  request before oRPC can read it.
- SSR dehydration of a pending query that rejects redacts `ORPCError` to a plain `Error`, losing the
  `code` and `data`. When an error state must survive SSR, fold it into a result union with oRPC's
  `safe()` inside a server function. The required-session check throws `redirect()` on a defined
  `UNAUTHORIZED`.
- `RPCLink` has no default type parameter: annotate `RPCLink<Record<never, never>>` or let inference
  run end-to-end.
- A middleware set on one procedure runs after oRPC validates that procedure's input. Set a check
  that must come before validation on the implementer instead, as `createQAAccount` does with its
  scope check.
