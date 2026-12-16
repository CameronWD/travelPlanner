-- Unplanned (CONTEXT.md Unplanned): an Item added as something that happened without being planned; addedById is who added it through the quick add.
ALTER TABLE "Item" ADD COLUMN "unplanned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Item" ADD COLUMN "addedById" TEXT;
