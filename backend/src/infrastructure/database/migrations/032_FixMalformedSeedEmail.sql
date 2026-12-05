-- Migration: 032_FixMalformedSeedEmail.sql
-- Сид 023 создал учителя с адресом 'marina.cher nova@primakov.school' (пробел внутри).
-- Email.create() отвергает такой адрес, и одна строка роняла весь список пользователей
-- (GET /api/admin/users -> 400 "Failed to find users"). Исправляем, если правильный адрес свободен.
UPDATE users
SET email = 'marina.chernova@primakov.school', updated_at = NOW()
WHERE email = 'marina.cher nova@primakov.school'
  AND NOT EXISTS (SELECT 1 FROM users WHERE email = 'marina.chernova@primakov.school');
