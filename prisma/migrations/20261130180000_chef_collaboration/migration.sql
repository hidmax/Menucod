-- CreateTable
CREATE TABLE "chef_collections" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shareToken" TEXT NOT NULL,
    "manageToken" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chef_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chef_items" (
    "id" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "imageUrl" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "composition" TEXT NOT NULL DEFAULT '',
    "priceKopecks" INTEGER,
    "weightValue" INTEGER,
    "weightUnit" "WeightUnit",
    "calories" INTEGER,
    "proteins" DOUBLE PRECISION,
    "fats" DOUBLE PRECISION,
    "carbs" DOUBLE PRECISION,
    "spiciness" INTEGER NOT NULL DEFAULT 0,
    "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "variants" JSONB NOT NULL DEFAULT '[]',
    "filledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chef_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chef_collections_shareToken_key" ON "chef_collections"("shareToken");

-- CreateIndex
CREATE UNIQUE INDEX "chef_collections_manageToken_key" ON "chef_collections"("manageToken");

-- CreateIndex
CREATE INDEX "chef_collections_createdAt_idx" ON "chef_collections"("createdAt");

-- CreateIndex
CREATE INDEX "chef_items_collectionId_sortOrder_idx" ON "chef_items"("collectionId", "sortOrder");

-- AddForeignKey
ALTER TABLE "chef_items" ADD CONSTRAINT "chef_items_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "chef_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
