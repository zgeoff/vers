import type { Agent } from 'undici';

export interface ServiceLinkContext {
  readonly actingUserID?: string | null;
}

// the DOM lib's `RequestInit` carries no `dispatcher` field, though undici's global `fetch` honors
// one; this alias attaches a dispatcher without an excess-property error or a cast
export type ServiceFetchInit = RequestInit & { readonly dispatcher?: Agent };
