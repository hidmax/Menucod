CREATE TABLE "dish_image_retirements" (
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dish_image_retirements_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "dishes_imageKey_idx" ON "dishes"("imageKey");
