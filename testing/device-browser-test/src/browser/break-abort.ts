export function breakAbort() {
  Object.defineProperty(IDBTransaction.prototype, 'abort', { value: () => {} });
}
