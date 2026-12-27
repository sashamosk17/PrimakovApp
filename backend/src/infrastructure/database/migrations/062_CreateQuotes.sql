-- BE-270: цитаты для карточки «Мысль дня», список ведёт администрация.
CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY,
  text VARCHAR(500) NOT NULL,
  author VARCHAR(120),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Цитата, которая раньше была зашита в приложении: карточка не должна пропасть после обновления.
INSERT INTO quotes (id, text, author) VALUES (
  'c1000000-0000-4000-8000-000000000001',
  'Учиться побеждать, оставаясь человеком — главная цель гимназиста.',
  'Гимназия им. Е.М. Примакова'
) ON CONFLICT (id) DO NOTHING;
