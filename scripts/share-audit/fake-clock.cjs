// Preloaded with `node --require` by `npm run dev:audit`, so every process
// `next dev` spawns inherits it through NODE_OPTIONS. It shifts only the
// no-argument Date (Date.now() and new Date()) by the millisecond offset in
// the file named by SHARE_AUDIT_CLOCK_FILE, so a capture script can move the
// dev server's clock between shots without touching app code.
const fs = process.getBuiltinModule("node:fs");

const file = process.env.SHARE_AUDIT_CLOCK_FILE;

if (file) {
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  const REREAD_MS = 200;
  let offset = 0;
  let readAt = -Infinity;

  const currentOffset = () => {
    const t = realNow();
    if (t - readAt >= REREAD_MS) {
      readAt = t;
      try {
        const text = fs.readFileSync(file, "utf8").trim();
        const n = /^-?\d+$/.test(text) ? Number(text) : 0;
        offset = Number.isSafeInteger(n) && Math.abs(n) <= 8e15 ? n : 0;
      } catch {
        offset = 0;
      }
    }
    return offset;
  };

  const fakeNow = () => realNow() + currentOffset();

  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      if (args.length === 0) return Reflect.construct(target, [fakeNow()], newTarget);
      return Reflect.construct(target, args, newTarget);
    },
    apply(target) {
      return new target(fakeNow()).toString();
    },
    get(target, prop, receiver) {
      if (prop === "now") return fakeNow;
      return Reflect.get(target, prop, receiver);
    },
  });
}
