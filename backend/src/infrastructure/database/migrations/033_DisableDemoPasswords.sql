-- BE-06: сиды 007 и 023 создают учётки (в т.ч. ADMIN) с общеизвестным паролем.
-- Заменяем демо-хеш значением, не совпадающим ни с одним паролем. Только если хеш не менялся.
-- password_changed_at отзывает токены, выданные этим учёткам.
-- Вернуть доступ: сброс пароля в админке; на демо-сервере — демо-скрипт (BE-07).
UPDATE users
SET password_hash = '!disabled-demo-password',
    password_changed_at = NOW(),
    updated_at = NOW()
WHERE password_hash = '$2b$10$mK8KNqzJVfCg9K.or.NXOuxFfn4eB5PRMjs.6pamXXYqbtJv4VMsa';
