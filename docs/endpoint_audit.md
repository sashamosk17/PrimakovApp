# Эндпоинты backend и результаты аудита (BE-132, 2026-12-17)

Список снят с `backend/src/presentation/routes` и `main.ts`; задачи — в [backlog.md](backlog.md).
Роли: SA = SUPERADMIN, «все вошедшие» = STUDENT, TEACHER, STAFF, ADMIN, SA. Везде, кроме строк «аноним», без токена — 401.
«—» — отдельных находок по эндпоинту нет.

Маршрутов в роутерах: 92, плюс `GET /health`, `GET /api/health` (аноним, BE-168) и раздача admin-web `GET *`.


## /api/auth

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `POST /api/auth/login` | аноним | BE-133, BE-138 |
| `POST /api/auth/register` | аноним (всегда 403) | BE-138, BE-175 |

## /api/users

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/users/teachers` | все вошедшие | BE-140 |
| `GET /api/users/me` | все вошедшие | BE-140 |
| `PUT /api/users/me` | все вошедшие | BE-77, BE-86, BE-87, BE-139, BE-140 |
| `PUT /api/users/me/password` | все вошедшие | BE-138, BE-140 |
| `GET /api/users/me/sessions` | все вошедшие | BE-164 |
| `DELETE /api/users/me/sessions/:sessionId` | все вошедшие | BE-164 |
| `GET /api/users/me/notifications` | все вошедшие | BE-166 |
| `PUT /api/users/me/notifications` | все вошедшие | BE-166 |
| `GET /api/users/me/stats` | все вошедшие | BE-165 |
| `GET /api/users/directory` | все вошедшие | BE-125, BE-140 |
| `GET /api/users/:id/profile` | все вошедшие | BE-140, BE-145, BE-167 |
| `GET /api/users/:id/avatar` | все вошедшие | BE-254 |

## /api/schedule

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/schedule/user/:userId/:date` | своё — все вошедшие; чужое — TEACHER, STAFF, ADMIN, SA; STUDENT — ещё расписание учителей | BE-96, BE-142, BE-145 |
| `GET /api/schedule/:groupId` | TEACHER, STAFF, ADMIN, SA | BE-96, BE-112, BE-142, BE-175 |
| `GET /api/schedule/:groupId/:date` | TEACHER, STAFF, ADMIN, SA | BE-142, BE-145, BE-175 |

## /api/deadlines

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/deadlines` | все вошедшие | BE-115 |
| `POST /api/deadlines` | все вошедшие | BE-115, BE-134, BE-150 |
| `POST /api/deadlines/check-alerts` | ADMIN, SA | BE-107, BE-152 |
| `PATCH /api/deadlines/:deadlineId/complete` | все вошедшие | BE-151 |

## /api/notifications

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/notifications` | все вошедшие, только свои | BE-176 |
| `PATCH /api/notifications/read-all` | все вошедшие, только свои | BE-176 |
| `PATCH /api/notifications/:notificationId/read` | все вошедшие, только свои | BE-176 |

## /api/ratings

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/ratings` | ADMIN, SA | BE-143 |
| `POST /api/ratings` | STUDENT | BE-118, BE-163 |

## /api/stories

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/stories` | все вошедшие | BE-97, BE-143 |
| `POST /api/stories/:storyId/view` | все вошедшие | BE-161 |
| `PUT, DELETE /api/stories/:storyId/like` | все вошедшие | BE-265 |
| `GET /api/stories/:storyId/likes` | ADMIN, SA | BE-265 |
| `POST /api/stories` | TEACHER, ADMIN, SA | BE-98, BE-99, BE-159, BE-162 |
| `PUT /api/stories/:storyId` | TEACHER, ADMIN, SA | BE-135, BE-159…BE-162 |
| `DELETE /api/stories/:storyId` | TEACHER, ADMIN, SA | BE-135, BE-161, BE-162 |

## /api/announcements

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/announcements` | все вошедшие | BE-110, BE-143 |
| `GET /api/announcements/category/:category` | все вошедшие | BE-110, BE-143 |

## /api/rooms

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/rooms` | все вошедшие | BE-143 |
| `GET /api/rooms/:number` | все вошедшие | BE-143 |
| `GET /api/rooms/building/:building` | все вошедшие | BE-143 |
| `GET /api/rooms/building/:building/floor/:floor` | все вошедшие | BE-143, BE-145 |

## /api/requests

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `POST /api/requests` | все вошедшие | BE-77, BE-105, BE-141 |
| `GET /api/requests` | все вошедшие | BE-141, BE-157 |
| `GET /api/requests/assigned` | STAFF, ADMIN, SA | BE-141, BE-187, BE-209 |
| `PATCH /api/requests/:id/status` | STAFF, ADMIN, SA | BE-89, BE-130, BE-131, BE-145, BE-187, BE-220 |
| `GET /api/requests/active` | STAFF, ADMIN, SA | BE-141 |
| `GET /api/requests/type/:type` | STAFF, ADMIN, SA | BE-157, BE-175 |

## /api/canteen

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/canteen/menu/today` | все вошедшие | BE-109, BE-143 |
| `GET /api/canteen/menu/:date` | все вошедшие | BE-143, BE-145 |
| `GET /api/canteen/menu/:date/:mealType` | все вошедшие | BE-143, BE-145 |

## /api/grades

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/grades/my` | все вошедшие | BE-103, BE-142 |
| `POST /api/grades/admin/import` | — | удалён (BE-149) |

## /api/houses

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/houses/standings` | все вошедшие | BE-141, BE-155 |
| `POST /api/houses/award` | TEACHER, STAFF, ADMIN, SA | BE-156 |

## /api/boarding

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `POST /api/boarding/check-in` | STUDENT | BE-120, BE-137, BE-141 |
| `GET /api/boarding/my-status` | все вошедшие | BE-141 |
| `POST /api/boarding/leave-request` | STUDENT | BE-141, BE-154, BE-206 |
| `GET /api/boarding/admin/roster` | STAFF, ADMIN, SA | BE-83, BE-120, BE-137 |
| `GET /api/boarding/admin/leave-requests` | STAFF, ADMIN, SA | BE-83 |
| `PATCH /api/boarding/admin/leave-requests/:id/status` | STAFF, ADMIN, SA | BE-141, BE-182 |

## /api/admin

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/admin/canteen/menu/:date` | STAFF, ADMIN, SA | BE-175 |
| `POST /api/admin/canteen/menu` | STAFF, ADMIN, SA | BE-171 |
| `POST /api/admin/canteen/items` | STAFF, ADMIN, SA | BE-90, BE-92, BE-124, BE-173, BE-217 |
| `PUT /api/admin/canteen/items/:id` | STAFF, ADMIN, SA | BE-90, BE-92, BE-124, BE-173 |
| `DELETE /api/admin/canteen/items/:id` | STAFF, ADMIN, SA | BE-90, BE-92, BE-124, BE-173 |
| `POST /api/admin/canteen/copy-week` | STAFF, ADMIN, SA | BE-94 |
| `GET /api/admin/dashboard` | ADMIN, SA | BE-116, BE-144, BE-250 |
| `GET /api/admin/audit-logs` | ADMIN, SA | BE-111, BE-144, BE-146 |
| `GET /api/admin/users` | ADMIN, SA | BE-101, BE-146, BE-172 |
| `GET /api/admin/users/:id/profile` | ADMIN, SA | BE-90, BE-144 |
| `POST /api/admin/users` | ADMIN, SA | BE-101, BE-146, BE-172 |
| `PUT /api/admin/users/:id` | ADMIN, SA | BE-90, BE-93, BE-136, BE-139, BE-147, BE-172, BE-175 |
| `PATCH /api/admin/users/:id` | ADMIN, SA | BE-90, BE-93, BE-136, BE-139, BE-147, BE-172 |
| `PATCH /api/admin/users/:id/status` | ADMIN, SA | BE-136, BE-180 |
| `DELETE /api/admin/users/:id` | ADMIN, SA | BE-90, BE-93, BE-136, BE-139, BE-147, BE-172, BE-180 |
| `POST /api/admin/users/import` | ADMIN, SA | BE-174 |
| `POST /api/admin/users/:id/reset-password` | ADMIN, SA | BE-90, BE-180 |
| `GET /api/admin/requests` | ADMIN, SA | BE-89, BE-130, BE-144, BE-209 |
| `PATCH /api/admin/requests/:id` | ADMIN, SA | BE-89, BE-130, BE-144 |
| `GET /api/admin/ratings` | ADMIN, SA | BE-57, BE-117, BE-144 |
| `PATCH /api/admin/ratings/:id/status` | ADMIN, SA | BE-57, BE-117, BE-144 |
| `DELETE /api/admin/ratings/:id` | ADMIN, SA | BE-57, BE-117, BE-144 |
| `GET /api/admin/subjects` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `POST /api/admin/subjects` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `DELETE /api/admin/subjects/:id` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `GET /api/admin/teachers/:teacherId/subjects` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174, BE-175 |
| `POST /api/admin/teachers/:teacherId/subjects` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `DELETE /api/admin/teachers/:teacherId/subjects/:subjectId` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `GET /api/admin/teacher-assignments` | ADMIN, SA | BE-144, BE-170, BE-173, BE-174 |
| `GET /api/admin/schedules` | ADMIN, SA | BE-127, BE-169, BE-170, BE-171 |
| `POST /api/admin/schedules` | ADMIN, SA | BE-127, BE-169, BE-170, BE-171 |
| `PATCH /api/admin/schedules/lessons/:id/substitute` | ADMIN, SA | BE-127, BE-169, BE-170, BE-171 |
| `PATCH /api/admin/schedules/lessons/:id/homework` | ADMIN, SA | BE-256 |
| `POST /api/admin/schedules/lessons` | ADMIN, SA | BE-127, BE-169, BE-170, BE-171 |
| `DELETE /api/admin/schedules/:scheduleId/lessons/:lessonId` | ADMIN, SA | BE-127, BE-169, BE-170, BE-171 |
| `POST /api/admin/announcements` | ADMIN, SA | BE-93, BE-110 |
| `PUT /api/admin/announcements/:id` | ADMIN, SA | BE-93, BE-110 |
| `DELETE /api/admin/announcements/:id` | ADMIN, SA | BE-93, BE-110 |
| `POST /api/admin/grades/import` | ADMIN, SA | BE-88, BE-148 |
| `GET /api/admin/boarding/roster` | ADMIN, SA | BE-144, BE-175 |

## /api/version

| Эндпоинт | Роли | Задачи |
| --- | --- | --- |
| `GET /api/version` | аноним | — |

## Недостающие эндпоинты

- Лента уведомлений для центра уведомлений Flutter — добавлена в BE-176 (`/api/notifications`).
- Отзыв сессии и статистика профиля работали на моках — исправлено в BE-164, BE-165.

## Что не проверялось

- Сервер и БД не запускались: находки получены чтением кода.
- Поля ответов и клиентские модели сверены выборочно; значения `mealType` в admin-web и формат дат выезда во Flutter не сверялись.
