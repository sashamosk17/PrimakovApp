-- BE-184: фото профиля — только data:image в base64. По внешней ссылке чужой сервер узнаёт IP и время
-- каждого, кто открыл профиль. Правило — как isAllowedAvatarUrl и MAX_AVATAR_URL_LENGTH в userSchemas.ts.
UPDATE users
SET avatar_url = NULL
WHERE avatar_url IS NOT NULL
  AND (
    avatar_url !~ '^data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$'
    OR length(split_part(avatar_url, ',', 2)) % 4 <> 0
    OR length(avatar_url) > 200000
  );
