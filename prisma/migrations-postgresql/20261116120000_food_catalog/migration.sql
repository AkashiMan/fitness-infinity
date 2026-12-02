-- Nutrition numbers are intentionally null.
-- Fill kcal_per_100g and protein_g_per_100g from FNRI PhilFCT or USDA before members rely on them.
-- source stays [GYM TO FILL IN / VERIFY] until those values are checked.

CREATE TABLE "foods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "kcal_per_100g" DECIMAL(6,1),
    "protein_g_per_100g" DECIMAL(5,1),
    "default_serving_label" TEXT NOT NULL,
    "default_serving_grams" DECIMAL(6,1) NOT NULL,
    "source" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foods_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "foods_name_idx" ON "foods"("name");

ALTER TABLE "food_logs" ADD COLUMN "food_id" UUID;
ALTER TABLE "food_logs" ADD COLUMN "grams" DECIMAL(6,1);
ALTER TABLE "food_logs" ADD COLUMN "protein_g" DECIMAL(6,1);

CREATE INDEX "food_logs_food_id_idx" ON "food_logs"("food_id");

ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "foods" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "foods" FROM anon, authenticated;

INSERT INTO "foods" ("name", "aliases", "default_serving_label", "default_serving_grams", "source") VALUES
('White rice, cooked', ARRAY['rice','kanin'], '1 cup cooked', 158.0, '[GYM TO FILL IN / VERIFY]'),
('Brown rice, cooked', ARRAY['brown rice'], '1 cup cooked', 195.0, '[GYM TO FILL IN / VERIFY]'),
('Garlic fried rice', ARRAY['sinangag'], '1 cup', 160.0, '[GYM TO FILL IN / VERIFY]'),
('Chicken adobo', ARRAY['adobo','adobong manok'], '1 cup', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Pork adobo', ARRAY['adobong baboy'], '1 cup', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Sinigang na baboy', ARRAY['sinigang','pork sinigang'], '1 bowl', 350.0, '[GYM TO FILL IN / VERIFY]'),
('Sinigang na hipon', ARRAY['shrimp sinigang'], '1 bowl', 350.0, '[GYM TO FILL IN / VERIFY]'),
('Tinolang manok', ARRAY['tinola','chicken tinola'], '1 bowl', 350.0, '[GYM TO FILL IN / VERIFY]'),
('Nilagang baka', ARRAY['nilaga','beef nilaga'], '1 bowl', 350.0, '[GYM TO FILL IN / VERIFY]'),
('Beef tapa', ARRAY['tapa'], '1 serving', 100.0, '[GYM TO FILL IN / VERIFY]'),
('Tocino', ARRAY['pork tocino'], '1 serving', 80.0, '[GYM TO FILL IN / VERIFY]'),
('Longganisa', ARRAY['sausage'], '2 pieces', 70.0, '[GYM TO FILL IN / VERIFY]'),
('Boiled egg', ARRAY['egg','itlog'], '1 large', 50.0, '[GYM TO FILL IN / VERIFY]'),
('Scrambled egg', ARRAY['scrambled eggs'], '1 egg', 61.0, '[GYM TO FILL IN / VERIFY]'),
('Chicken breast, grilled', ARRAY['chicken breast'], '1 piece', 120.0, '[GYM TO FILL IN / VERIFY]'),
('Chicken thigh, cooked', ARRAY['chicken thigh'], '1 piece', 110.0, '[GYM TO FILL IN / VERIFY]'),
('Fried chicken', ARRAY['fried chicken piece'], '1 piece', 140.0, '[GYM TO FILL IN / VERIFY]'),
('Pork chop, grilled', ARRAY['pork chop'], '1 piece', 120.0, '[GYM TO FILL IN / VERIFY]'),
('Pork belly, cooked', ARRAY['liempo'], '1 slice', 80.0, '[GYM TO FILL IN / VERIFY]'),
('Bangus, fried', ARRAY['milkfish','fried bangus'], '1 piece', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Tilapia, fried', ARRAY['tilapia'], '1 piece', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Canned tuna in water', ARRAY['tuna'], '1 can, drained', 120.0, '[GYM TO FILL IN / VERIFY]'),
('Fried tofu', ARRAY['tofu','tokwa'], '1 piece', 50.0, '[GYM TO FILL IN / VERIFY]'),
('Lakatan banana', ARRAY['banana','saging'], '1 piece', 100.0, '[GYM TO FILL IN / VERIFY]'),
('Boiled saba banana', ARRAY['saba'], '1 piece', 80.0, '[GYM TO FILL IN / VERIFY]'),
('Apple', ARRAY['mansanas'], '1 medium', 182.0, '[GYM TO FILL IN / VERIFY]'),
('Mango', ARRAY['mangga'], '1 medium', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Papaya', ARRAY['ripe papaya'], '1 cup', 145.0, '[GYM TO FILL IN / VERIFY]'),
('White bread', ARRAY['bread','sliced bread'], '2 slices', 56.0, '[GYM TO FILL IN / VERIFY]'),
('Pandesal', ARRAY['bread roll'], '1 piece', 35.0, '[GYM TO FILL IN / VERIFY]'),
('Oatmeal, cooked', ARRAY['oatmeal','oats'], '1 cup', 234.0, '[GYM TO FILL IN / VERIFY]'),
('Whole milk', ARRAY['milk','gatas'], '1 cup', 244.0, '[GYM TO FILL IN / VERIFY]'),
('Low-fat milk', ARRAY['skim milk'], '1 cup', 245.0, '[GYM TO FILL IN / VERIFY]'),
('Coffee with sugar', ARRAY['coffee','kape'], '1 cup', 240.0, '[GYM TO FILL IN / VERIFY]'),
('Instant noodles, cooked', ARRAY['instant noodles','ramen'], '1 pack cooked', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Lugaw', ARRAY['rice porridge'], '1 bowl', 300.0, '[GYM TO FILL IN / VERIFY]'),
('Arroz caldo', ARRAY['chicken rice porridge'], '1 bowl', 300.0, '[GYM TO FILL IN / VERIFY]'),
('Champorado', ARRAY['chocolate rice porridge'], '1 bowl', 250.0, '[GYM TO FILL IN / VERIFY]'),
('Pancit canton', ARRAY['pancit','stir-fried noodles'], '1 cup', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Pancit bihon', ARRAY['bihon'], '1 cup', 140.0, '[GYM TO FILL IN / VERIFY]'),
('Spaghetti', ARRAY['pasta'], '1 cup', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Burger', ARRAY['hamburger'], '1 sandwich', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Hotdog', ARRAY['hot dog'], '1 piece', 50.0, '[GYM TO FILL IN / VERIFY]'),
('Cheese slice', ARRAY['cheese'], '1 slice', 21.0, '[GYM TO FILL IN / VERIFY]'),
('Peanut butter', ARRAY['peanuts'], '1 tablespoon', 16.0, '[GYM TO FILL IN / VERIFY]'),
('Yogurt', ARRAY['yoghurt'], '1 cup', 245.0, '[GYM TO FILL IN / VERIFY]'),
('Boiled kangkong', ARRAY['kangkong','water spinach'], '1 cup', 90.0, '[GYM TO FILL IN / VERIFY]'),
('Sauteed ampalaya', ARRAY['ampalaya','bitter melon'], '1 cup', 120.0, '[GYM TO FILL IN / VERIFY]'),
('Ginisang monggo', ARRAY['monggo','mung beans'], '1 cup', 200.0, '[GYM TO FILL IN / VERIFY]'),
('Pinakbet', ARRAY['mixed vegetables'], '1 cup', 180.0, '[GYM TO FILL IN / VERIFY]'),
('Laing', ARRAY['taro leaves in coconut'], '1 cup', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Kare-kare', ARRAY['oxtail stew'], '1 cup', 250.0, '[GYM TO FILL IN / VERIFY]'),
('Lechon kawali', ARRAY['crispy pork'], '1 serving', 100.0, '[GYM TO FILL IN / VERIFY]'),
('Sisig', ARRAY['pork sisig'], '1 cup', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Pork barbecue skewer', ARRAY['bbq','pork barbecue'], '1 stick', 60.0, '[GYM TO FILL IN / VERIFY]'),
('Fish balls', ARRAY['fishball'], '4 pieces', 80.0, '[GYM TO FILL IN / VERIFY]'),
('Banana cue', ARRAY['caramel banana'], '1 serving', 120.0, '[GYM TO FILL IN / VERIFY]'),
('Turon', ARRAY['banana lumpia'], '1 piece', 80.0, '[GYM TO FILL IN / VERIFY]'),
('Boiled kamote', ARRAY['kamote','sweet potato'], '1 piece', 150.0, '[GYM TO FILL IN / VERIFY]'),
('Corn on the cob', ARRAY['corn','mais'], '1 ear', 90.0, '[GYM TO FILL IN / VERIFY]');
