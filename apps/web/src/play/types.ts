export type SiteAccount =
  | { readonly kind: 'signed-in'; readonly accountID: string }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'no-answer' };
