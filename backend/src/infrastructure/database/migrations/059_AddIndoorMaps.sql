-- Планы этажей: версии пакетов, геометрия этажей и привязка справочника кабинетов (docs/campus_indoor.md).
-- Записи rooms не удаляются: прежние остаются непроверенными ручными. Повторный запуск безопасен.

CREATE TABLE IF NOT EXISTS map_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package VARCHAR(50) NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'plan',
  title VARCHAR(200) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'draft',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  checksum CHAR(64) NOT NULL,
  source VARCHAR(500) NOT NULL,
  approval JSONB,
  buildings JSONB NOT NULL DEFAULT '[]'::jsonb,
  graph JSONB NOT NULL DEFAULT '{"nodes": [], "edges": []}'::jsonb,
  rooms JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  CONSTRAINT map_versions_kind_check CHECK (kind IN ('plan', 'rooms')),
  CONSTRAINT map_versions_status_check CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT uq_map_versions_package_checksum UNIQUE (package, checksum)
);

COMMENT ON COLUMN map_versions.kind IS 'plan — планы этажей, rooms — список кабинетов без геометрии';
COMMENT ON COLUMN map_versions.rooms IS 'Строки списка кабинетов (kind = rooms)';

CREATE UNIQUE INDEX IF NOT EXISTS uq_map_versions_published ON map_versions (package) WHERE status = 'published';

-- История публикаций: одну версию можно опубликовать повторно, поэтому снимок хранится у публикации, а не у версии
CREATE TABLE IF NOT EXISTS map_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES map_versions(id) ON DELETE CASCADE,
  position BIGINT GENERATED ALWAYS AS IDENTITY,
  rooms_snapshot JSONB NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reverted_at TIMESTAMPTZ
);

COMMENT ON COLUMN map_publications.rooms_snapshot IS 'Кабинеты до и после публикации — для отката и поиска ручных правок';

CREATE INDEX IF NOT EXISTS idx_map_publications_version ON map_publications (version_id, position DESC);

CREATE TABLE IF NOT EXISTS floor_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES map_versions(id) ON DELETE CASCADE,
  building VARCHAR(20) NOT NULL,
  level INTEGER NOT NULL,
  outline JSONB NOT NULL,
  holes JSONB NOT NULL,
  spaces JSONB NOT NULL,
  CONSTRAINT uq_floor_plans_version_building_level UNIQUE (version_id, building, level)
);

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS name_en VARCHAR(100);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS block VARCHAR(20);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS type VARCHAR(20)
  CONSTRAINT rooms_type_check CHECK (type IN (
    'classroom', 'lab', 'hall', 'library', 'canteen', 'sport', 'office', 'medical',
    'wc', 'common', 'corridor', 'stairs', 'lift', 'entrance', 'service'
  ));
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS access VARCHAR(10) NOT NULL DEFAULT 'all'
  CONSTRAINT rooms_access_check CHECK (access IN ('all', 'staff'));
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS map_key VARCHAR(64);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS map_version_id UUID REFERENCES map_versions(id) ON DELETE SET NULL;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS verification VARCHAR(10) NOT NULL DEFAULT 'unverified'
  CONSTRAINT rooms_verification_check CHECK (verification IN ('unverified', 'verified'));
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS source VARCHAR(10) NOT NULL DEFAULT 'manual'
  CONSTRAINT rooms_source_check CHECK (source IN ('manual', 'registry', 'plan'));
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN rooms.source IS 'Кто создал запись: manual — вручную, registry — список кабинетов, plan — публикация плана';

-- Номер уникален в пределах корпуса. Прежнее ограничение UNIQUE (number) на разных базах названо по-разному
DO $$
DECLARE
  existing RECORD;
BEGIN
  FOR existing IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'number'
     WHERE c.contype = 'u'
       AND c.conrelid = 'rooms'::regclass
       AND c.conkey = ARRAY[a.attnum]
  LOOP
    EXECUTE format('ALTER TABLE rooms DROP CONSTRAINT %I', existing.conname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rooms_building_number ON rooms (building, number);
CREATE INDEX IF NOT EXISTS idx_rooms_number ON rooms (number);
CREATE INDEX IF NOT EXISTS idx_rooms_map_version ON rooms (map_version_id);
