let stores = new WeakMap<object, Map<string, unknown>>();
const objectIds = new WeakMap<object, number>();
const symbolIds = new Map<symbol, number>();
let nextId = 0;

function idOf(value: object): number {
  let id = objectIds.get(value);
  if (id === undefined) {
    id = nextId++;
    objectIds.set(value, id);
  }
  return id;
}

function symbolId(value: symbol): number {
  let id = symbolIds.get(value);
  if (id === undefined) {
    id = nextId++;
    symbolIds.set(value, id);
  }
  return id;
}

function keyPart(arg: unknown): string {
  if (arg === undefined) return "u";
  if (arg === null) return "n";
  switch (typeof arg) {
    case "string":
      return `s:${arg}`;
    case "number":
      return `d:${arg}`;
    case "bigint":
      return `b:${arg}`;
    case "boolean":
      return `t:${arg}`;
    case "symbol":
      return `y:${symbolId(arg)}`;
    default:
      return `o:${idOf(arg as object)}`;
  }
}

export const requestCache = {
  cache<F extends (...a: never[]) => unknown>(fn: F): F {
    const wrapped = ((...args: never[]) => {
      let store = stores.get(fn);
      if (!store) {
        store = new Map();
        stores.set(fn, store);
      }
      const key = JSON.stringify(args.map(keyPart));
      if (!store.has(key)) store.set(key, fn(...args));
      return store.get(key);
    }) as F;
    return wrapped;
  },
  reset() {
    stores = new WeakMap();
  },
};
