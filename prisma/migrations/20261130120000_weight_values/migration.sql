-- Граммовка: несколько значений через слэш (дробные допускаются), одна единица на блюдо.
-- Старое одиночное значение переносится в массив, затем поле удаляется.

ALTER TABLE "dishes"
  ADD COLUMN "weightValues" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[];
UPDATE "dishes" SET "weightValues" = ARRAY["weightValue"::DOUBLE PRECISION] WHERE "weightValue" IS NOT NULL;
ALTER TABLE "dishes" DROP COLUMN "weightValue";

ALTER TABLE "dish_variants"
  ADD COLUMN "weightValues" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[];
UPDATE "dish_variants" SET "weightValues" = ARRAY["weightValue"::DOUBLE PRECISION] WHERE "weightValue" IS NOT NULL;
ALTER TABLE "dish_variants" DROP COLUMN "weightValue";
