-- BE-285: история отметок «уехал / не уехал». Записи только добавляются: исправление — новая строка.
-- group_name — класс на момент отметки, чтобы перевод в следующий класс не менял историю.
CREATE TABLE IF NOT EXISTS boarding_departure_marks (
  id UUID PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL,
  departed BOOLEAN NOT NULL,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  marked_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_boarding_departures_time
  ON boarding_departure_marks (marked_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_boarding_departures_student
  ON boarding_departure_marks (student_id, marked_at DESC);
-- Ключ на users без индекса замедляет стирание учётки (BE-70)
CREATE INDEX IF NOT EXISTS idx_boarding_departures_marked_by
  ON boarding_departure_marks (marked_by);
