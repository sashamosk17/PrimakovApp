-- BE-266: трек, который звучит при просмотре сторис (https-ссылка). NULL — без музыки.
ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_url TEXT;
