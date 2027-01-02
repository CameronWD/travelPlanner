-- Trip wrapped (CONTEXT.md Trip wrapped): when a Traveller wrapped the Trip; null until then.
ALTER TABLE "Trip" ADD COLUMN "wrappedAt" TIMESTAMP(3);
