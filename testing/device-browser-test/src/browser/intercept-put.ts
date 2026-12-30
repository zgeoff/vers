export function interceptPut(index: number, run: (store: IDBObjectStore, row: object) => unknown) {
  const prototype = IDBObjectStore.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, 'put');
  const put: unknown = original?.value;
  let remaining = index;

  if (!original || typeof put !== 'function') {
    throw new Error('This browser has no IDBObjectStore.put');
  }

  const restore = () => {
    Object.defineProperty(prototype, 'put', original);
  };

  Object.defineProperty(prototype, 'put', {
    ...original,
    value(this: IDBObjectStore, row: object) {
      if (remaining > 0) {
        remaining -= 1;

        const request: unknown = Reflect.apply(put, this, [row]);

        return request;
      }

      restore();

      return run(this, row);
    },
  });

  return restore;
}
