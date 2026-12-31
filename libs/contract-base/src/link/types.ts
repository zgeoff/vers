import type { ClientContext } from '@orpc/client';
import type { RPCLinkOptions } from '@orpc/client/fetch';

export type LinkFetch<T extends ClientContext> = NonNullable<RPCLinkOptions<T>['fetch']>;
