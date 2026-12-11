let stores = new WeakMap<object, Map<string, unknown>>();

export const requestCache = {
  cache<F extends (...a: never[]) => unknown>(fn: F): F {
    const wrapped = ((...args: never[]) => {
      let store = stores.get(fn);
      if (!store) {
        store = new Map();
        stores.set(fn, store);
      }
      const key = JSON.stringify(args);
      if (!store.has(key)) store.set(key, fn(...args));
      return store.get(key);
    }) as F;
    return wrapped;
  },
  reset() {
    stores = new WeakMap();
  },
};
