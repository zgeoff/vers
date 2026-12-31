interface RowKey {
  readonly kind: string;
  readonly id: string;
}

export function formatRowKey(key: RowKey) {
  return `${key.kind}:${key.id}`;
}
