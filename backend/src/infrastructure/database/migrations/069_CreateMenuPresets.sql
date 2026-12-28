-- BE-291, BE-292: готовые меню на неделю и сведения о том, чем заполнена неделя календаря.
-- Сами блюда недели лежат в canteen_menu и menu_items: приложение читает только их.
CREATE TABLE IF NOT EXISTS menu_presets (
  id UUID PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_menu_presets_name ON menu_presets (lower(name));

CREATE TABLE IF NOT EXISTS menu_preset_items (
  id UUID PRIMARY KEY,
  preset_id UUID NOT NULL REFERENCES menu_presets(id) ON DELETE CASCADE,
  day SMALLINT NOT NULL CHECK (day BETWEEN 1 AND 7),
  meal_type VARCHAR(20) NOT NULL CHECK (meal_type IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK')),
  dish_id UUID NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  display_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_menu_preset_items_preset ON menu_preset_items(preset_id);
CREATE INDEX IF NOT EXISTS idx_menu_preset_items_dish ON menu_preset_items(dish_id);

CREATE TABLE IF NOT EXISTS canteen_weeks (
  id UUID PRIMARY KEY,
  week_start DATE NOT NULL UNIQUE CHECK (EXTRACT(ISODOW FROM week_start) = 1),
  preset_id UUID REFERENCES menu_presets(id) ON DELETE SET NULL,
  is_customized BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_canteen_weeks_preset ON canteen_weeks(preset_id);
COMMENT ON COLUMN canteen_weeks.is_customized IS 'Изменена вручную: правка готового меню её не трогает';
