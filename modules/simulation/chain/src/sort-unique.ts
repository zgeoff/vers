export function sortUnique<Value>(
  values: ReadonlyArray<Value>,
  getKey: (value: Value) => string,
): Array<Value> {
  if (!Array.isArray(values)) {
    throw new TypeError('Expected a list');
  }

  const indexed = values.map((value: Value) => ({ key: getKey(value), value }));

  indexed.sort((left, right) => Number(left.key > right.key) - Number(left.key < right.key));

  return indexed.map((pair, index) => {
    if (indexed[index - 1]?.key === pair.key) {
      throw new TypeError('Duplicate key');
    }

    return pair.value;
  });
}
