-- BE-290: общий список блюд. Пункт меню — снимок блюда на день: правка блюда не переписывает прошедшие дни.
CREATE TABLE IF NOT EXISTS dishes (
  id UUID PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  name_en VARCHAR(255),
  description TEXT,
  description_en TEXT,
  category VARCHAR(50),
  calories INTEGER,
  protein DECIMAL(5,2),
  carbs DECIMAL(5,2),
  fat DECIMAL(5,2),
  weight INTEGER,
  price DECIMAL(10,2),
  image_url TEXT,
  is_vegetarian BOOLEAN NOT NULL DEFAULT false,
  is_vegan BOOLEAN NOT NULL DEFAULT false,
  allergens TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);
COMMENT ON COLUMN dishes.archived_at IS 'Убрано из списка; в прошлых меню блюдо остаётся';

ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS dish_id UUID REFERENCES dishes(id) ON DELETE SET NULL;
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_en VARCHAR(255);
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS description_en TEXT;
CREATE INDEX IF NOT EXISTS idx_menu_items_dish_id ON menu_items(dish_id);

-- Список собирается из блюд, которые уже были в меню; поля — из самого позднего дня
INSERT INTO dishes (id, name, description, category, calories, protein, carbs, fat, weight, price, image_url,
                    is_vegetarian, is_vegan, allergens)
SELECT DISTINCT ON (lower(btrim(i.name)))
       gen_random_uuid(), btrim(i.name), i.description,
       -- В демо-данных категорией записан приём пищи
       CASE WHEN i.category NOT IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK') THEN i.category END, i.calories, i.protein, i.carbs, i.fat, i.weight, i.price,
       i.image_url, COALESCE(i.is_vegetarian, false), COALESCE(i.is_vegan, false), COALESCE(i.allergens, '{}')
  FROM menu_items i
  JOIN canteen_menu m ON m.id = i.menu_id
 WHERE btrim(i.name) <> ''
 ORDER BY lower(btrim(i.name)), m.date DESC, i.id;

UPDATE menu_items i SET dish_id = d.id FROM dishes d WHERE lower(btrim(i.name)) = lower(d.name);

CREATE UNIQUE INDEX IF NOT EXISTS uq_dishes_active_name ON dishes (lower(name)) WHERE archived_at IS NULL;
