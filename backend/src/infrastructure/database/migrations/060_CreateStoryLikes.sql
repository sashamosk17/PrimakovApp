-- BE-265: лайки сторис, по одному от пользователя. Первичный ключ заодно служит индексом для выборки по сторис.
CREATE TABLE IF NOT EXISTS story_likes (
  story_id UUID NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  liked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_story_likes_user_id ON story_likes(user_id);
