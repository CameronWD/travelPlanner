-- Spec 2026-12-02 D5: the ~480px WebP copy of a Journal photo, at `${storageKey}-sm`.
ALTER TABLE "Attachment" ADD COLUMN "smallKey" TEXT;
