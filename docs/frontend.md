# Архитектура и декомпозиция Frontend (Flutter / Riverpod)

Данный документ содержит исчерпывающее техническое описание клиентской части **PrimakovApp**, написанной на Flutter (Dart). Включает детальный разбор всех экранов, провайдеров состояния (Riverpod), виджетов, API-сервисов и дизайн-системы.

---

## 1. Архитектурный паттерн клиента

Мобильное приложение построено по реактивному паттерну **MVVM / Layered Architecture with Riverpod**:

```mermaid
graph TD
    subgraph UI ["UI Layer (Виджеты и Экраны)"]
        Screens[Screens: HomeScreen, ScheduleScreen, CanteenMenuScreen...]
        Widgets[Atomic Reusable Widgets: LessonCard, DeadlineCard, GlassmorphicAppBar...]
    end

    subgraph State ["State Management Layer (Riverpod 2.x)"]
        Notifiers[StateNotifier / AsyncNotifier: AuthNotifier, ScheduleNotifier...]
        UIProviders[UI Providers: isDarkModeProvider, tabIndexProvider...]
    end

    subgraph DomainModel ["Model Layer (DTO & Business Logic)"]
        Models[api_models.dart: User, Lesson, Schedule, Deadline, Rating, Story...]
    end

    subgraph Network ["Network & Service Layer (Dio 5.x)"]
        Services[API Services: AuthService, ScheduleService, CanteenService...]
        DioClient[Dio Singleton: JWT Interceptor + Error Interceptor]
    end

    subgraph Storage ["Persistence Layer"]
        Prefs[SharedPreferences: Token, ThemeMode, UserPreferences]
    end

    Screens --> Notifiers
    Widgets --> Notifiers
    Screens --> UIProviders
    Notifiers --> Services
    Notifiers --> Models
    Services --> DioClient
    DioClient <--> Prefs
    DioClient <-->|REST API JSON| Backend[Node.js Express Backend]
```

### 1.1. Навигационная структура (Navigator 2.0 / IndexedStack)
Точка входа: [flutter/lib/main.dart](../flutter/lib/main.dart)
- `PrimakovApp` проверяет провайдер `isAuthenticatedProvider`:
  - `false` $\rightarrow$ `AuthNavigator`: стек авторизации (`LoginScreen`).
  - `true` $\rightarrow$ `MainNavigator`: постоянный нижний бар (`BottomNavigationBar`) с 4 вкладками на базе `IndexedStack`: вкладка строится при первом открытии, потом сохраняет состояние и скролл:
    1. **Tab 0 (`Home`)**: [HomeScreen](../flutter/lib/screens/main/home_screen.dart) — Bento Grid дашборд со сторис, балансом столовой, цитатой дня и новостями.
    2. **Tab 1 (`Schedule`)**: [ScheduleScreen](../flutter/lib/screens/main/schedule_screen.dart) — Календарная лента индивидуального расписания с деталями уроков и ДЗ.
    3. **Tab 2 (`Services`)**: [ServicesScreen](../flutter/lib/screens/main/services_screen.dart) — Каталог гимназических сервисов в трёх разделах: «Учёба», «Жизнь в школе», «Обращения и новости».
    4. **Tab 3 (`Profile`)**: [ProfileScreen](../flutter/lib/screens/main/profile_screen.dart) — Профиль пользователя, роль, смена пароля, переключение темной темы и выход.

**Роль `STAFF` (сотрудник, BE-74).** `UserRole.STAFF` разбирается из ответа сервера; `UserRole.hasStudentFeatures` для неё `false`: на `Home` нет карточек дедлайнов, успеваемости и пансиона (и соответствующих запросов), в `Services` нет плиток «Успеваемость» и «Пансион», в диалоге ДЗ расписания нет перехода в дедлайны. Кнопка начисления баллов Домов в `HouseCupScreen` у STAFF есть (BE-24d). Роль подписана «Сотрудник» в шапке, профиле и справочнике. Экран пансиона (плитка в `Services`, виджет на `Home`, запрос статуса) открыт только STUDENT — `UserRole.canUseBoarding` (BE-78): у TEACHER и ADMIN его тоже нет. Экранов обработки пансиона для STAFF в клиентах пока нет. Тест — `flutter/test/staff_role_test.dart`.

---

## 2. Поэкранная декомпозиция (Screens Directory)

Расположение: [flutter/lib/screens/](../flutter/lib/screens)

### 2.1. Группа авторизации (`screens/auth/`)
| Экран | Файл | Ответственность | Используемые Providers | Вызываемые Actions / Маршруты |
| :--- | :--- | :--- | :--- | :--- |
| **LoginScreen** | [login_screen.dart](../flutter/lib/screens/auth/login_screen.dart) | Ввод email и пароля, валидация, анимация логотипа, вход в систему. | `authProvider`, `isDarkModeProvider` | `ref.read(authProvider.notifier).login(email, pass)`. На планшете форма по центру, не шире 420. Самостоятельной регистрации нет: под формой текст «Аккаунт выдаёт гимназия» (ключ `accountIssuedBySchool`). |

### 2.2. Основные экраны и вкладки (`screens/main/`)
| Экран | Файл | Ответственность | Состояние и Виджеты | Граничные состояния (Edge cases) |
| :--- | :--- | :--- | :--- | :--- |
| **HomeScreen** | [home_screen.dart](../flutter/lib/screens/main/home_screen.dart) | Главный интерактивный дашборд. Горизонтальная лента Stories, карточка баланса столовой, карточка сегодняшнего расписания, блок дедлайнов, лента новостей гимназии ([news_card.dart](../flutter/lib/screens/main/home/news_card.dart)): нажатие на левую или правую половину текста и горизонтальный свайп листают новости, «Читать полностью» есть только у текста длиннее пяти строк. Внизу — «Мысль дня» ([quote_card.dart](../flutter/lib/screens/main/home/quote_card.dart), `quoteProvider`): цитата с сервера, обновляется с новым школьным днём; если список пуст или не загрузился, карточки нет (BE-270). На планшете плитки занимают всю ширину: две колонки с 720 dp (слева статус дня, чек-ин, расписание, дедлайны и столовая; справа истории, новости, успеваемость, цитата) и три с 1100 dp (FL-70). Карточка статуса дня (FL-72): с 22:00 до 5:00 — «Уже поздно, пора спать» и время первого урока (вечером из расписания на завтра; не загрузилось — времени нет); до первого урока час и больше — «Первый урок в 09:00»; меньше часа — обратный отсчёт в минутах. | `storyProvider`, `deadlineProvider`, `scheduleProvider`, `authProvider`. Виджеты: `StoryCard`, `TodayScheduleWidget`. | Скелетонная загрузка при обновлении через `RefreshIndicator`. Если сторис нет — скрытие секции. |
| **ScheduleScreen** | [schedule_screen.dart](../flutter/lib/screens/main/schedule_screen.dart) | Уроки выбранного дня, неделя с понедельника по воскресенье. На телефоне дни — лента сверху, с 720 dp — столбец слева, а уроки справа на всю ширину ([week_days.dart](../flutter/lib/screens/main/schedule/week_days.dart)). | `scheduleDayProvider`, `authProvider`. Виджеты: `WeekStrip`, `WeekColumn`, `RestDayCard`, `LessonCard`. | Воскресенье без уроков: «Воскресенье — день отдыха» и ссылка на дедлайны (у `STAFF` ссылки нет). Другой день без уроков: «Нет уроков на эту дату». Ошибка загрузки: «Расписание недоступно» и «Повторить». |
| **LessonDetailScreen** | [lesson_detail_screen.dart](../flutter/lib/screens/main/lesson_detail_screen.dart) | Урок: время и день, кабинет и этаж, преподаватель, текст домашнего задания. Кабинет — просто текст, переходы собраны в кнопках. | Принимает `Lesson` и день. Преподаватель → `UserProfileDetailScreen` на день урока; «Маршрут до кабинета» → `CampusMapScreen(startsRoute: true)`; «Расписание кабинета» → `RoomScheduleScreen`; «Оценить учителя» (только ученик) → `TeacherRatingsScreen` с выбранным учителем. | Нет задания — «ДЗ не задано», у STAFF блока нет; кабинета нет на плане — пояснение вместо кнопок; учётка учителя удалена — строка не нажимается. |
| **DeadlineScreen** | [deadline_screen.dart](../flutter/lib/screens/main/deadline_screen.dart) | Менеджер учебных дедлайнов с фильтрами («Все», «В процессе», «Выполненные», «Просроченные»). | `deadlineProvider`. Виджеты: `DeadlineCard`, `ConfettiWidget` при завершении задачи. | Пустой список: плашка с иллюстрацией и кнопкой «Добавить дедлайн». |
| **AddDeadlineScreen** | [add_deadline_screen.dart](../flutter/lib/screens/main/add_deadline_screen.dart) | Форма нового дедлайна — шторка по высоте содержимого, на широком экране до 560 px. Обязательно только название. Дата и время — по желанию: после выбора даты время 23:59, его можно изменить; дату можно убрать. Предмет — с подсказками по первым буквам (предметы своих дедлайнов и общий список), можно ввести свой или оставить «Без предмета». Ошибка сохранения показывается в самой форме, введённое не теряется. Дедлайны без срока — группа «Без срока» в конце списка (FL-66). |
| **StoryViewerScreen** | [story_viewer_screen.dart](../flutter/lib/screens/main/story_viewer_screen.dart) | Полноэкранный современный сторис-плеер (Instagram/Telegram style): сегментированный индикатор прогресса, свайп влево и вправо ведёт страницу за пальцем, нажатие слева — предыдущая, в остальном месте — следующая, пауза — пока палец на экране, свайп вниз для закрытия. Кнопок управления нет; их заменяют действия экранного диктора, стрелки и Esc, с диктором история не листается сама. Внизу — оверлей Frosted Glass с описанием и кликабельной интерактивной кнопкой-пилюлей (`url_launcher`). Музыка истории (`musicUrl`, BE-266): [story_music.dart](../flutter/lib/services/story_music.dart) на `audioplayers`; молчит при удержании, при закрытии, в фоне и с экранным диктором, кнопка звука есть только у историй с музыкой. С музыкой история идёт 15 секунд, без неё или без звука — 6. | `storyProvider`, `storyMutedProvider`. Автоматическая отправка `markStoryAsViewed(storyId)`. | Ошибка загрузки картинки: показ фирменного градиента с текстом описания. Ошибка трека: история идёт без музыки. |
| **ServicesScreen** | [services_screen.dart](../flutter/lib/screens/main/services_screen.dart) | Плитки по разделам, состав зависит от роли. «Учёба»: Успеваемость, Расписание, Мои показатели и Мои результаты (учитель), Анкеты (ученик), Рейтинги. «Жизнь в школе»: Столовая, Карта, Пансион (ученик), Кубок Домов. «Обращения и новости»: Заявки, Объявления. В шапке сквозной поиск людей. | Навигация на `GradesScreen`, `ScheduleScreen`, `TeachingStatisticsScreen`, `SurveyResultsScreen`, `SurveysScreen`, `TeacherRatingsScreen`, `CanteenMenuScreen`, `CampusMapScreen`, `BoardingScreen`, `HouseCupScreen`, `RequestsScreen`, `AnnouncementsScreen`, `PeopleDirectoryScreen`. | Сквозной поиск учащихся и учителей с открытием их профиля `UserProfileDetailScreen`. |
| **PeopleDirectoryScreen** | [people_directory_screen.dart](../flutter/lib/screens/main/people_directory_screen.dart) | Справочник людей гимназии со строкой поиска, фильтрами по ролям (Все, Ученики, Учителя), карточками контактов и праздничными бейджами ДР 🎂. | `directorySearchProvider`. Виджеты карточек людей, чипы именинников. | Пустое состояние поиска: «Никого не найдено по запросу». Кнопка сброса фильтра. При ошибке загрузки — состояние ошибки с текстом `loadFailed` и кнопкой «Повторить» (инвалидирует `directorySearchProvider`) вместо прежних фиктивных людей. Контакты и дата рождения чужих людей сервер не отдаёт. |
| **UserProfileDetailScreen** | [user_profile_detail_screen.dart](../flutter/lib/screens/main/user_profile_detail_screen.dart) | Детальная карточка любого пользователя: фото, класс/роль, дата рождения, возраст, быстрые контакты (звонок, email, telegram), расписание с листанием дней. | `userProfileProvider(userId)` — профиль и сегодняшние уроки; `userDayLessonsProvider` — уроки другого дня (`?date=`). Открытие ссылок через `url_launcher`. | Телефон, Telegram и кнопки связи показаны, только если сервер их прислал (BE-307); свой профиль показан глазами других; если уроков нет — информативный бейдж; при ошибке загрузки расписания — состояние ошибки `loadFailed` с повтором (инвалидирует `userProfileProvider`), а не фиктивные уроки. |
| **ProfileScreen** | [profile_screen.dart](../flutter/lib/screens/main/profile_screen.dart), части — `screens/main/profile/` | Личный кабинет (FL-76): фото, роль, бейдж Дома; у ученика — сводка дедлайнов (к сдаче, просрочено, сдано, ближайший срок); карточка личных данных с кнопкой «Изменить»; публичный профиль — переключатели «Показывать телефон» и «Показывать Telegram» (BE-307) и просмотр «Как меня видят другие»; уведомления, язык, безопасность, оформление, помощь, выход. Среднего балла и посещаемости нет: оценки — на своём экране, посещаемость в системе не ведётся. На широком экране — колонка 640 px. | `authProvider`, `profileProvider`, `deadlineProvider` (тот же список, что на экране дедлайнов), `uiProvider`, `sessionsProvider`. | Дедлайны не загрузились — прочерки и «Повторить»; пустой контакт — «Не указано»; настройка уведомлений не сохранилась — переключатель возвращается, показана ошибка. |
| **EditProfileScreen** | [edit_profile_screen.dart](../flutter/lib/screens/main/edit_profile_screen.dart) | Редактирование личных данных: имя, фамилия, дата рождения (с DatePicker), номер телефона, Telegram никнейм. | `userProvider`, `authProvider`. | Предзаполнение текущих значений, валидация непустых полей; обновление состояния в `authProvider`. |
| **ChangePasswordScreen**| [change_password_screen.dart](../flutter/lib/screens/main/change_password_screen.dart)| Смена пароля из профиля; режим `forced: true` — обязательная смена временного пароля после входа (ACC-01): `main.dart` показывает его вместо `MainNavigator`, пока `user.mustChangePassword`; назад уйти нельзя, есть «Выйти»; временный пароль из входа (только в памяти `AuthState.temporaryPassword`) повторно не спрашивается. | `profileProvider` → `AuthNotifier.applyPasswordChange` сохраняет новый токен. | Политика как на сервере (`utils/password_policy.dart`), RU/EN. |
| **SettingsScreen** | [settings_screen.dart](../flutter/lib/screens/main/settings_screen.dart) | Настройки уведомлений (пуши, дедлайны, расписание), переключение темы, информация о версии приложения. | `uiProvider`, `isDarkModeProvider`. | Мгновенное сохранение в `SharedPreferences`. |
| **NotificationCenterScreen** | [notification_center_screen.dart](../flutter/lib/screens/main/notification_center_screen.dart) | Центр уведомлений, открывается колокольчиком на главной, в расписании и дедлайнах: фильтры, «Прочитать все», «Показать ещё» (по 50), обновление жестом. Счётчик колокольчика — `unreadCount` сервера; список обновляется и при возврате в приложение. | `notificationProvider` | `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |

### 2.3. Вспомогательные функциональные экраны (`screens/`)
| Экран | Файл | Ответственность | Состояние и Сервисы |
| :--- | :--- | :--- | :--- |
| **GradesScreen** | [grades_screen.dart](../flutter/lib/screens/main/grades_screen.dart) | Журнал успеваемости (МЭШ) и калькулятор **«Расчёт оценки»**: сводная Bento-карточка среднего балла, список предметов с чипами оценок (5 — изумрудный, 4 — синий, 3 — янтарный) и коэффициентами весов (1 / 1.5 / 2). В калькуляторе ([grade_calculator_sheet.dart](../flutter/lib/screens/main/grades/grade_calculator_sheet.dart)) ученик выбирает коэффициент 1–3 и добавляет оценки от 2 до 5; видны балл сейчас, новый балл и итоговая оценка, округлённая как на сервере. | `gradesProvider` (с офлайн-кэшированием в Hive `grades_cache_box`). |
| **HouseCupScreen** | [house_cup_screen.dart](../flutter/lib/screens/main/house_cup_screen.dart) | Экран Кубка Лиги Домов (House Cup): турнирная таблица 4 домов гимназии (Север, Юг, Восток, Запад), динамические бейджи лидерства, карточки домов в фирменных цветах, история начисления баллов по категориям (Спорт, Академические, Творчество, Волонтерство). | `houseProvider` (с кэшированием в Hive `house_cache_box`). |
| **BoardingScreen** | [boarding_screen.dart](../flutter/lib/screens/main/boarding_screen.dart) | Сервис гимназического пансиона (Boarding Life): динамический QR-код пропуска на КПП, статус вечерней переклички (roll call) с геолокацией, подача и отслеживание статуса заявки на выезд на выходные (Weekend Leave). | `boardingProvider` (с кэшированием в Hive `boarding_cache_box`). |
| **CanteenMenuScreen** | [canteen_menu_screen.dart](../flutter/lib/screens/canteen_menu_screen.dart) | Меню на сегодня одним списком с вкладками Завтрак, Обед, Ужин, Перекус; у блюда калории, вес и цена. От 600 dp — ещё полный состав, БЖУ и аллергены. | `canteenProvider`. Открывается на приёме пищи по московскому времени; вкладка следует за прокруткой, в самом низу горит последняя секция. Нажатая вкладка держится до ручной прокрутки. |
| **SurveysScreen**, **SurveyFormScreen** | [screens/survey](../flutter/lib/screens/survey/surveys_screen.dart) | Плитка «Анкеты» у ученика: идущие опросы, анкета на каждого учителя класса, отметка об отправке (BE-295) |
| **SurveyResultsScreen** | [survey_results_screen.dart](../flutter/lib/screens/survey/survey_results_screen.dart) | Плитка «Мои результаты» у учителя: средние, число оценок, комментарии по открытым опросам (BE-296) |
| **TeachingStatisticsScreen** | [teaching_statistics_screen.dart](../flutter/lib/screens/statistics/teaching_statistics_screen.dart) | Плитка «Мои показатели» у учителя: период, класс, предмет, уроки и домашние задания по классам, ссылка на результаты СОП; Excel и PDF — через системное «Поделиться» (`share_plus`) (BE-297, BE-298) |
| **TeacherRatingsScreen**| [teacher_ratings_screen.dart](../flutter/lib/screens/teacher_ratings_screen.dart)| Выбор учителя. Ученик ставит оценку от 1 до 5 с комментарием и видит пояснение шкалы. Администрация видит среднюю «из 5», число оценок и отзывы; скрытые отзывы не учитываются. Строки RU/EN. |
| **CampusMapScreen** | [campus_map_screen.dart](../flutter/lib/features/campus_map/ui/campus_map_screen.dart) | Объёмная карта территории: масштаб, выбор корпуса или блока, карточка объекта, поиск, RU/EN, обе темы, работает без сети. Внутри корпусов, для которых опубликован план: этажи, помещения, маршруты. Открывается плиткой «Карта» в «Сервисах», а с `roomId` — из урока. Переключатель «Карта \| Аудитории»: справочник с поиском, фильтрами (корпус, этаж, назначение) и группировкой по этажам; на телефоне он заменяет карту, от 840 dp стоит слева от неё. Карточка кабинета одна для карты, справочника и поиска: маршрут, показ на карте, расписание по дням недели. | `campusMapProvider` (`assets/campus/campus_map.json`), `indoorCatalogProvider`, `floorPlanProvider`, `routeGraphProvider`, `roomProvider`, `roomFilterProvider`, `roomWeekProvider`. |
| **RequestsScreen** | [requests_screen.dart](../flutter/lib/screens/requests/requests_screen.dart) | «Заявки»: первая вкладка — форма (тип, что случилось, кабинет, подробности, срочность; обязательна только тема), вторая — «Мои заявки» с числом активных. После отправки открывается список. Категории формы: «Техника», «Ремонт», «Уборка», «Другое». В списке по умолчанию только невыполненные (новые и в работе); фильтры «Выполненные», «Отменённые», «Все» (в «Все» активные выше завершённых). В карточке сразу видны статус, дата, тема, категория с кабинетом, начало описания, исполнитель (только персоналу) и последний ответ; полное описание и история — по нажатию (BE-272). | `requestProvider`, `requestCommentsProvider`, `roomProvider`. |
| **AnnouncementsScreen**| [announcements_screen.dart](../flutter/lib/screens/announcements_screen.dart)| Интерактивная лента объявлений. По нажатию открывается модальное окно (Apple-style Bottom Sheet) с полным текстом объявления (`SelectableText`), кнопкой копирования текста в буфер обмена и возможностью поделиться. Фильтры по категориям. | `announcementProvider`. |

### 2.3.1. Модуль карты кампуса (`features/campus_map/`)
| Слой | Что делает |
| :--- | :--- |
| `domain/` | Модель территории в метрах: покрытия, разметка, парковки, деревья, объекты; поиск и его ранжирование, геометрия. Об экране не знает |
| `data/` | Загрузка JSON; для данных с сервера заменяется только провайдер |
| `rendering/` | Проекция, сцена (порядок отрисовки, попадание нажатия), палитра, раскладка подписей, кэш плиток. Рисование разделено: `ground_artist`, `building_artist`, `tree_artist`; их собирает `scene_artist` |
| `camera/` | Положение, пределы, перевод «экран ↔ сцена» |
| `state/` | `CampusNavigation` — что выбрано: объект, корпус, этаж, помещение, маршрут и его этап. Стадия экрана (`MapStage`) выводится из этих данных, а не хранится; `back()` снимает их по одной |
| `ui/` | Жесты и полёты камеры, карточки, поиск, переключатель этажей, панель маршрута |

- Сцена рисуется плитками (`scene_cache`): несколько штук за кадр, под недостающими лежит грубый слой всей территории, поэтому после быстрого приближения резкость приходит постепенно. Память плиток ограничена по размеру экрана (обычно 25–50 МБ на телефоне, не больше 72), при нехватке памяти они сбрасываются. Под открытым планом территория готовится в половинной чёткости.
- Размытое не рисуется по большим контурам в каждой плитке или кадре: пятна луга, фонари и тень этажа — готовые картинки (`soft_patch`), тени зданий обрезаются по плитке. Почему — в [аудите](engineering/performance-audit-2026-12.md).
- Подписи (`label_layout`, `campus_labels`) выбирают место из нескольких вариантов: не под элементами интерфейса, не на чужом здании и не на выбранном объекте. Когда тесно, отдельные корпуса сворачиваются в значок с номером. Их можно скрыть кнопкой; выбор действует до перезапуска.
- Закрытие карточки возвращает камеру туда, где она была до первого выбора; если карту сдвинули рукой, она остаётся на месте — и при повороте экрана тоже. Отступы считаются от `viewPadding`, поэтому клавиатура карту не двигает. «Показать весь кампус» — отдельная кнопка.
- Поиск (`domain/campus_search`) понимает синонимы, номер класса (в том числе «5а», «9-й») и одну опечатку. Синонимы задаются в `KEYWORDS` генератора карты.
- Деревья на общем и среднем плане — заранее нарисованные спрайты (`drawAtlas`), вблизи — контуры; крупный план записывается только для видимой области.
- На вертикальном экране север сверху, на широком — слева.
- Геометрию собирает `flutter/tool/campus_map/build_campus_map.py`; JSON вручную не правится. Источники, парковки и точность — в [campus_map_survey.md](campus_map_survey.md). Высоты приблизительные, число рядов окон — рисунок, а не официальная этажность.
- **Планы этажей.** Формат, проверки и импорт — в [campus_indoor.md](campus_indoor.md). Каталог помещений загружается с картой, этаж — при открытии, схема проходов — при построении маршрута. Состав помещений решает сервер по роли.
- Копии планов хранятся в Hive отдельно для каждого пользователя и роли; копии прежних версий и других пользователей удаляются при загрузке каталога. Копия показывается, только если нет связи: отказ сервера ею не подменяется.
- Этаж (`floor_scene`) — одна запись рисунка в метрах; масштаб её не меняет. Подпись стоит целиком внутри своего помещения: номер с названием, только номер, значок или ничего. Пока кабинеты мелкие, подписаны блоки.
- **Здание открывается приближением.** Открывается то, что под курсором или между пальцами. Мера — масштаб, при котором здание целиком видно в середине экрана: с 1,12 тает крыша, с 1,45 открывается план, закрывается он с 0,8. Запас между порогами не даёт карте дёргаться туда-обратно. Переключает только человек (жест, колесо, кнопки), полёты камеры — нет; камера при этом остаётся на месте. План нужного этажа запрашивается заранее, остальные не грузятся; пока плана нет, здание выглядит как снаружи. Вернулись в то же здание — открыт прежний этаж и помещение. С отключёнными анимациями промежуточных видов нет.
- Раскрытие рисует `ShellPainter`: сначала крыша, за ней фасады, в конце остаётся контур 14%. Прежний и новый этаж сменяются с небольшим сдвигом, верхние этажи не рисуются.
- Смена этажа камеру не двигает. Выход из здания возвращает её туда, где она была до входа.
- Маршрут (`domain/routing`) — A* по одной схеме проходов для улицы, входов, этажей и переходов; закрытые и служебные места в путь не попадают. Конец пути (`MapPoint`) — помещение, вход или здание целиком: тогда подходит любой его вход. Новый маршрут начинается от главного входа, если он есть в данных. Где находится человек, приложение не знает: этапы он листает сам. Путь через улицу сначала показан целиком, во время маршрута — по этапам, этаж переключается вместе с этапом; «Готово» оставляет карточку места назначения. Для демо-планов расстояние и время не показываются.
- «Маршрут до кабинета» есть у урока, только если кабинет есть на опубликованном плане. Карта открывается с готовым местом назначения, остаётся выбрать, откуда идти. «Назад» сразу возвращает к уроку, крестик маршрута оставляет карточку кабинета.
- Замеры планов (24.12.2026). Web, плотность 2, самый долгий кадр: вход в здание 100–167 мс, смена этажа 56, сдвиг 33–56, приближение 122–144. Android x86_64 на эмуляторе, Impeller: смена этажа до 82 мс, память 120–165 МБ. При первом полёте камеры после запуска эмулятор один раз останавливался на 1–10 с, при повторных — не дольше 142 мс; со Skia паузы до 0,6 с в любой момент. Вероятная причина — первая сборка шейдеров драйвером; на телефоне не проверено.
- Корпуса с общим `complex` в данных карты архитектурно составляют одно целое; карточка показывает соседей и говорит, что учебные корпуса и спортивный блок соединены внутри.
- Маршрут между помещениями предпочитает внутренние переходы: при выборе пути улица считается втрое длиннее (если путь начинается или кончается на улице — нет), на показанное время это не влияет. «Маршрут» у части корпуса («Столовая», «Сцена») ведёт в одноимённое помещение (`pointOfObject`), у остальных частей — ко входу в корпус.
- Кабинет находится и по подписи на стене: «B120», с латинской или русской буквой.
- Сравнение версий (25.12.2026, Web, 390×844, плотность 2, один прогон, мс: p50/p95/p99/худший; первый проход). Приближение: третья итерация 11/67/100/100, четвёртая 11/33/67/67, пятая 22/67/156/156 — в пятой при этом открывается здание. Сдвиг у всех 11/22/33/33–44, первое открытие карты: 322, 155 и 145 худший. Шестнадцать открытий карты добавляют к памяти около 6 МБ с затуханием, в четвёртой так же; десять открытий здания приближением — 0,2 МБ. На Android пятая итерация не измерялась.
- Дата урока передаётся в карту: расписание кабинета открывается на этом дне и сохраняет его при переходе между кабинетами.
- Снимки: [docs/screenshots/campus_map](screenshots/campus_map), планы этажей — в `indoor/`, пятая итерация — в `unified/`, сравнение второй и третьей итераций — в `compare/`.

### 2.4. Доступность и ошибки
- У каждой команды есть имя, цель нажатия от 48 dp, контраст текста от 4,5 в обеих темах. Проверяют `test/screens_accessibility_test.dart` и `test/screens_contrast_test.dart` на 20 экранах; новый экран добавляется в `test/helpers/app_screens.dart`.
- Ширина от 320 до 1440 dp — `test/adaptive_layout_test.dart`. Плитки сервисов: 2 колонки, с 720 dp — 4 (при крупном шрифте порог растёт вместе с ним).
- Текст исключения на экран не выводится: `lib/config/ui_error.dart` даёт понятное сообщение, `ApiFailure` различает нет сети, 429 со сроком и отказ сервера.
- Рейтинги видят ученик и администрация, личные оценки — ученик: `UserRole.canOpenRatings`, `canRateTeachers`, `hasPersonalGrades` (FL-33).

---

## 3. Декомпозиция провайдеров состояния (State Management / Riverpod)

Расположение: [flutter/lib/providers/](../flutter/lib/providers)

| Провайдер | Файл | Тип состояния | Ключевые методы | Взаимодействие с API |
| :--- | :--- | :--- | :--- | :--- |
| **`authProvider`** | [auth_provider.dart](../flutter/lib/providers/auth_provider.dart) | `AsyncValue<User?>` | `login(email, password)`, `logout()`, `checkAuthStatus()` | Вызывает `AuthService`, сохраняет токен в `SharedPreferences` и `ApiConfig.setToken()`. Выход стирает токен и офлайн-кэш; из резервных копий Android данные приложения исключены. |
| **`scheduleProvider`**| [schedule_provider.dart](../flutter/lib/providers/schedule_provider.dart)| `AsyncValue<Schedule?>` | `loadSchedule(userId, date)`, `selectDate(DateTime)` | Запрашивает `GET /api/schedule/user/:userId/:date` через `ScheduleService`. |
| **`deadlineProvider`**| [deadline_provider.dart](../flutter/lib/providers/deadline_provider.dart)| `AsyncValue<List<Deadline>>` | `loadDeadlines()`, `createDeadline(...)`, `completeDeadline(id)` | Вызывает `DeadlineService`. При отметке выполнения делает оптимистичное обновление списка в UI. |
| **`ratingProvider`** | [rating_provider.dart](../flutter/lib/providers/rating_provider.dart) | `AsyncValue<List<Rating>>` | `loadRatings()`, `rateTeacher(teacherId, rate, comment)` | Отправляет отзыв через `RatingService`, обновляет локальное состояние. |
| **`canteenProvider`** | [canteen_provider.dart](../flutter/lib/providers/canteen_provider.dart) | `AsyncValue<CanteenMenu?>` | `loadMenu(date, mealType)`, `selectMealType(MealType)` | Вызывает `CanteenService` (`GET /api/canteen/menu/:date/:mealType`). |
| **`roomProvider`** | [room_provider.dart](../flutter/lib/providers/room_provider.dart) | `RoomState` | `fetchRooms()` | `GET /api/rooms` через `IndoorRepository`, без связи — сохранённая копия. Неудачное обновление не стирает загруженный список, а отмечается в `failure` (нет связи / отказ сервера). |
| **`requestProvider`** | [request_provider.dart](../flutter/lib/providers/request_provider.dart) | `RequestState` | `fetchUserRequests(more: ...)`, `createRequest(...)` | Вызывает `RequestService` (`POST /api/requests`, `GET /api/requests`). |
| **`storyProvider`** | [story_provider.dart](../flutter/lib/providers/story_provider.dart) | `AsyncValue<List<Story>>` | `loadStories()`, `markAsViewed(storyId)`, `setLiked(storyId, liked)` | Вызывает `StoryService`. Лайк виден сразу; запросы идут по одному, при отказе возвращается прежнее состояние (BE-265). Сразу ставит истории `viewed: true`, поэтому кольцо на главной сереет без перезагрузки. |
| **`announcementProvider`**| [announcement_provider.dart](../flutter/lib/providers/announcement_provider.dart)| `AsyncValue<List<Announcement>>` | `loadAnnouncements()`, `filterByCategory(cat)` | Вызывает `AnnouncementService` (`GET /api/announcements`). |
| **`gradesProvider`** | [grades_provider.dart](../flutter/lib/providers/grades_provider.dart) | `AsyncValue<List<SubjectGradeSummary>>` | `loadGrades({period})`, `refresh()` | Вызывает `GradesService` (`GET /api/grades/my`), кэширует в Hive `grades_cache_box`. |
| **`houseProvider`** | [house_provider.dart](../flutter/lib/providers/house_provider.dart) | `AsyncValue<HouseCupInfo?>` | `loadStandings()`, `refresh()` | Вызывает `HouseService` (`GET /api/houses/standings`), кэширует в Hive `house_cache_box`. |
| **`boardingProvider`** | [boarding_provider.dart](../flutter/lib/providers/boarding_provider.dart) | `AsyncValue<BoardingStatus?>` | `loadStatus()`, `checkIn(coords, room)`, `requestLeave(...)` | Вызывает `BoardingService` (`GET /api/boarding/my-status`, `POST check-in`, `POST leave-request`), кэширует в Hive `boarding_cache_box`. |
| **`userProvider`** | [user_provider.dart](../flutter/lib/providers/user_provider.dart) | `AsyncValue<List<User>>` | `loadTeachers()`, `updateProfile(name, surname)`, `changePassword(...)` | Вызывает `UserService` (`GET /api/users/teachers`, `PUT /api/users/me`). |
| **`uiProvider`** | [ui_provider.dart](../flutter/lib/providers/ui_provider.dart) | `ThemeMode`, `int tabIndex` | `toggleDarkMode()`, `setTab(int index)`, `saveNotificationSettings(...)` | Управляет темной/светлой темой и индексами навигации. |

---

## 4. Каталог компонентов и переиспользуемых виджетов (Widgets)

Расположение: [flutter/lib/widgets/](../flutter/lib/widgets)

| Виджет | Файл | Описание и визуальное поведение |
| :--- | :--- | :--- |
| **GlassmorphicAppBar** | [glassmorphic_app_bar.dart](../flutter/lib/widgets/glassmorphic_app_bar.dart) | Верхняя панель в стиле матового стекла (Glassmorphism): размытие фона `BackdropFilter` (blur 10px), полупрозрачный фон, отображение аватарки или заголовка. |
| **LessonCard** | [lesson_card.dart](../flutter/lib/widgets/lesson_card.dart) | Карточка школьного урока: время, предмет, чип номера аудитории и этажа, имя преподавателя, индикатор наличия домашнего задания с цветовой маркировкой. |
| **TapTarget** | [tap_target.dart](../flutter/lib/widgets/tap_target.dart) | Нажимаемая область от 48 dp: имя, выбранное и отмеченное состояние для диктора, рамка фокуса клавиатуры. Вместо `GestureDetector` для чипов, вкладок и дней. |
| **CenteredSliver** | [centered_sliver.dart](../flutter/lib/widgets/centered_sliver.dart) | Держит содержимое по центру, не шире 760 dp (расписание, анкеты). |
| **UserAvatar** | [user_avatar.dart](../flutter/lib/widgets/user_avatar.dart) | Фото или инициалы. `userAvatarProvider` грузит фото видимых строк, не больше 40 в минуту; после 429 — пауза на минуту. |
| **DeadlineCard** | [deadline_card.dart](../flutter/lib/widgets/deadline_card.dart) | Карточка задания: название предмета, формулировка, дата сдачи, статус (PENDING / COMPLETED / OVERDUE), чекбокс для быстрого закрытия. |
| **StoryCard** | [story_card.dart](../flutter/lib/widgets/story_card.dart) | Круглая/овальная ячейка истории в горизонтальной ленте: градиентная обводка (красный акцент — непросмотренная, серый — просмотренная), миниатюра, имя новости. |
| **TodayScheduleWidget**| [today_schedule_widget.dart](../flutter/lib/widgets/today_schedule_widget.dart)| Компактный виджет для главной страницы: показывает следующий ближайший урок, текущий статус («Идет урок» / «Перемена») и кнопку перехода ко всему дню. |
| **UpcomingDeadlinesWidget**| [upcoming_deadlines_widget.dart](../flutter/lib/widgets/upcoming_deadlines_widget.dart)| Виджет дашборда: отображает топ-3 ближайших горящих дедлайна с расчетом оставшихся часов/дней. |
| **CustomButton** | [custom_button.dart](../flutter/lib/widgets/custom_button.dart) | Фирменная кнопка гимназии: скругление 14px, анимация нажатия, состояния `loading` (CircularProgressIndicator) и `disabled`. |
| **CustomTextField** | [custom_text_field.dart](../flutter/lib/widgets/custom_text_field.dart) | Поле ввода текста с иконками префикса/суффикса, переключателем видимости пароля, поддержкой темной темы и валидационными сообщениями. |
| **CustomDropdown** | [custom_dropdown.dart](../flutter/lib/widgets/custom_dropdown.dart) | Стилизованное выпадающее меню выбора (категории, аудитории, приоритеты заявок) со скругленными границами. |

---

## 5. Клиентский сетевой слой (API Services / Dio)

Расположение: [flutter/lib/services/api/](../flutter/lib/services/api)

Все сервисы используют единый сконфигурированный экземпляр `Dio` из [api_config.dart](../flutter/lib/config/api_config.dart).

1. **`auth_service.dart`**:
   - `login(email, password)` $\rightarrow$ `POST /api/auth/login`
2. **`schedule_service.dart`**:
   - `getScheduleByUserId(userId, date)` $\rightarrow$ `GET /api/schedule/user/$userId/$date`
   - `getScheduleByGroupId(groupId, date)` $\rightarrow$ `GET /api/schedule/$groupId/$date`
3. **`deadline_service.dart`**:
   - `getDeadlines({userId})` $\rightarrow$ `GET /api/deadlines`
   - `createDeadline(deadline)` $\rightarrow$ `POST /api/deadlines`
   - `setStatus(id, status)` $\rightarrow$ `PATCH /api/deadlines/$id/complete` с целевым статусом; срок отправляется в UTC, показывается через `Deadline.dueAt` (местное время)
4. **`rating_service.dart`**:
   - `getRatings()` $\rightarrow$ `GET /api/ratings`
   - `rateTeacher(teacherId, rate, comment)` $\rightarrow$ `POST /api/ratings`
5. **`canteen_service.dart`**:
   - `getTodaysMenu()` $\rightarrow$ `GET /api/canteen/menu/today`
   - `getMenuByDate(date)` $\rightarrow$ `GET /api/canteen/menu/$date`
   - `getMenuByDateAndMealType(date, mealType)` $\rightarrow$ `GET /api/canteen/menu/$date/$mealType`
6. **Кабинеты** — `features/campus_map/data/indoor_repository.dart`:
   - `rooms()` $\rightarrow$ `GET /api/rooms`
   - `roomWeek(roomId, monday)` $\rightarrow$ `GET /api/rooms/$id/schedule`
7. **`request_service.dart`**:
   - `createRequest(request)` $\rightarrow$ `POST /api/requests`
   - `getUserRequests()` $\rightarrow$ `GET /api/requests`
   - `updateStatus(id, status)` $\rightarrow$ `PATCH /api/requests/$id/status`
8. **`story_service.dart`**:
   - `getStories()` $\rightarrow$ `GET /api/stories`
   - `markStoryAsViewed(storyId)` $\rightarrow$ `POST /api/stories/$storyId/view`
   - `setStoryLike(storyId, liked:)` $\rightarrow$ `PUT` или `DELETE /api/stories/$storyId/like`
   - `quote_service.dart`: `getToday()` $\rightarrow$ `GET /api/quotes/today`
9. **`announcement_service.dart`**:
   - `getAnnouncements()` $\rightarrow$ `GET /api/announcements`
   - `getByCategory(category)` $\rightarrow$ `GET /api/announcements/category/$category`
10. **`grades_service.dart`**:
    - `getMyGrades({period})` $\rightarrow$ `GET /api/grades/my`
11. **`house_service.dart`**:
    - `getStandings()` $\rightarrow$ `GET /api/houses/standings`
12. **`boarding_service.dart`**:
    - `getMyStatus()` $\rightarrow$ `GET /api/boarding/my-status`
    - `checkIn(coords, room)` $\rightarrow$ `POST /api/boarding/check-in`
    - `requestLeave(startDate, endDate, reason, destination)` $\rightarrow$ `POST /api/boarding/leave-request`
13. **`user_service.dart`**:
    - `getTeachers()` $\rightarrow$ `GET /api/users/teachers` (с защищенным fallback пулом)
    - `getCurrentUser()` $\rightarrow$ `GET /api/users/me`
    - `searchDirectory({query, role, groupName})` $\rightarrow$ `GET /api/users/directory`
    - `getUserProfile(userId)` $\rightarrow$ `GET /api/users/$userId/profile`
    - `updateProfile(firstName, lastName, {birthDate, phone, telegram, showPhone, showTelegram})` $\rightarrow$ `PUT /api/users/me`
    - `changePassword(oldPass, newPass)` $\rightarrow$ `PUT /api/users/me/password`

---

## 6. Дизайн-система и темы (Theme & Tokens)

Расположение: [flutter/lib/config/](../flutter/lib/config)

- **[app_colors.dart](../flutter/lib/config/app_colors.dart)**:
  - Фирменные цвета: `primaryRed` (`#E31E24` — геральдический красный гимназии), `primaryRedDark` (`#B31419`).
  - Светлая тема: фон `#F8F9FA`, поверхность `#FFFFFF`, текст `#1A1C1D`, субтекст `#6C757D`.
  - Темная тема: фон `#121314`, поверхность `#1A1C1D`, контейнеры `#242729`, текст `#F8F9FA`.
  - Статусы: `successGreen` (`#28A745`), `warningYellow` (`#FFC107`), `errorRed` (`#DC3545`), `infoBlue` (`#17A2B8`).
- **[app_typography.dart](../flutter/lib/config/app_typography.dart)**:
  - Основной шрифт: **Manrope** (заголовки h1-h4, чипы, кнопки, цифры).
  - Вспомогательный шрифт: **Inter** (описания, длинные тексты, комментарии, формы ввода).
- **[app_spacing.dart](../flutter/lib/config/app_spacing.dart)**:
  - Сетка отступов: `xs: 4`, `sm: 8`, `md: 16`, `lg: 24`, `xl: 32`, `xxl: 48`.
  - Радиусы скругления: `radiusSm: 8`, `radiusMd: 14`, `radiusLg: 20`, `radiusPill: 999`.
- **[app_theme.dart](../flutter/lib/config/app_theme.dart)**:
  - Сборка `ThemeData` для `lightTheme` и `darkTheme` с отказом от базового Material Design в пользу академической эстетики, настройкой AppBar, BottomNavigationBar, CardTheme, DialogTheme и InputDecorationTheme.

### 6.1. Фирменные компоненты Primakov Design System
- **[primakov_card.dart](../flutter/lib/widgets/primakov_card.dart)**: Унифицированная карточка с тонкой контурной каймой (`subtleBorder`), без тени и поддержкой интерактивного отклика (InkWell/HapticFeedback).
- **[primakov_badge.dart](../flutter/lib/widgets/primakov_badge.dart)**: Микро-бейджи для статусных состояний (СЕЙЧАС, ВЫХОДНОЙ, ПЕРЕМЕНА, УРОКИ ОКОНЧЕНЫ) с пастельными подложками.
- **Иконография и микроанимации**: Библиотека `lucide_icons` для консистентных тонких иконок.
- **Тени и анимации (FL-68)**: карточки и кнопки отделяет рамка или цвет, теней и цветных ореолов у них нет. Тень остаётся только у того, что лежит поверх экрана: нижняя панель, шторки, окна, панели карты. Нажатие — `InkRipple` в обеих темах: стандартная для Android `InkSparkle` сыплет белые искры даже при прозрачном цвете. Вкладки открываются сразу, карточки не появляются по одной. Проверка — `test/calm_ui_test.dart`.

### 6.2. Локализация и мультиязычность мобильного приложения (Bilingual RU / EN)
- **[app_localizations.dart](../flutter/lib/config/app_localizations.dart)**:
  - Двуязычный словарь (Русский и English) с 100+ ключами, покрывающими все аспекты приложения:
    - Роли, авторизация и регистрация
    - Day Glance (динамический статус учебного дня)
    - Расписание, сетка звонков, дедлайны
    - Меню столовой, БЖУ, калории
    - Пансион Раздоры, вечерний чек-ин, пропуска
    - Лига Домов Примакова
    - Настройки профиля, 2FA, сессии, темы
- **[locale_provider.dart](../flutter/lib/providers/locale_provider.dart)**:
  - `LocaleNotifier` на базе Riverpod управляет текущей `Locale` (`ru` / `en`).
  - Сохранение выбранного языка в `SharedPreferences` (`app_language_code`).
  - Мгновенное переключение языка:
    1. Через карточку «Язык интерфейса» в `ProfileScreen` (модальный лист выбора с флагами).
    2. Через быстрый чип `RU | EN` на экране `LoginScreen` (доступно до входа в систему).

Полоса прокрутки (FL-65): ширина 6, скругление 3, отступ 2, без дорожки; цвет `outline`, при перетаскивании `onSurfaceVariant`. В приложении — `scrollbarTheme` обеих тем (действует и на выпадающие меню), в панели — класс `.menu-scroll` в `index.css` (список уведомлений в шапке). Списки системных `<select>` рисует браузер, их оформление не меняется.

---

## 7. Архитектура веб-панели администратора (React / TypeScript / Tailwind CSS)

Расположение: [admin-web/src/](../admin-web/src)

Веб-панель управления представляет собой единый центр администрирования всех аспектов экосистемы гимназии. Построена на стеке **React 19 + TypeScript 5.3 + Tailwind CSS v4 + Vite**.

### 7.1. Структура разделов и экранов
| Экран / Компонент | Файл | Ответственность и возможности управления |
| :--- | :--- | :--- |
| **StoriesView** | [StoriesView.tsx](../admin-web/src/pages/StoriesView.tsx) | Полный жизненный цикл историй гимназии: создание с пресетами изображений (Наука, Спорт, Театр, Кампус), заголовок, подзаголовок, время показа (секунды), внешняя ссылка (`linkUrl`) и кастомный текст кнопки (`linkText`), музыка по https-ссылке с прослушиванием в форме (`musicUrl`, BE-266), просмотр карточек историй, модальное редактирование и удаление. На карточке — число лайков, по нажатию — список поставивших с классом или ролью ([StoryLikesDialog.tsx](../admin-web/src/components/StoryLikesDialog.tsx), BE-265). Музыку выбирают файлом с компьютера (MP3/M4A до 10 МБ, `components/StoryMusicField.tsx`, BE-268) или задают https-ссылкой. «Импорт из Excel» (BE-279, `components/ExcelImportDialog.tsx` — общий для всех импортов, запросы — `api/importApi.ts`): шаблон, файл, предпросмотр с ошибками по строкам, подтверждение; в демо-режиме кнопки нет |
| **QuotesView** | [QuotesView.tsx](../admin-web/src/features/quotes/QuotesView.tsx) | Раздел «Мысль дня»: список цитат, добавление и правка в окне ([QuoteDialog.tsx](../admin-web/src/features/quotes/QuoteDialog.tsx)), удаление с подтверждением, повтор после ошибки загрузки, пустой список (BE-270). Текст и автор на двух языках, в списке видно, есть ли перевод; «Импорт из Excel» тем же окном, что у историй (BE-283). Приложение показывает английский текст при английском интерфейсе, без перевода — русский. |
| **AnnouncementsView** | [AnnouncementsView.tsx](../admin-web/src/features/announcements/AnnouncementsView.tsx) | Полный CRUD объявлений гимназии: публикация, модальное окно редактирования (`PUT /api/admin/announcements/:id`) с выбором категории, удаление (`DELETE /api/admin/announcements/:id`), выбор аудитории (роли и классы; по умолчанию «Увидят все») и даты «Показывать до», пометка «Истекло»; список берётся из `GET /api/admin/announcements`. |
| **HousesView** | [HousesView.tsx](../admin-web/src/pages/HousesView.tsx) | Управление Кубком Лиги Домов Примакова: турнирная таблица 4 домов («Север», «Юг», «Восток», «Запад»), баланс очков, модальное окно начисления/списания баллов (`POST /api/houses/award`) с выбором дома, причины, категории (Спорт, Наука, Творчество, Сообщество), ученика и класса, а также аудит-лог последних операций. Администраторам — «Импорт из Excel» (общий `ExcelImportDialog`, BE-284). |
| **BoardingView** | [BoardingView.tsx](../admin-web/src/pages/BoardingView.tsx) | Модуль пансиона гимназии: вечерняя перекличка (ростер чек-инов с датой, временем и статусом комнаты), таблица заявок на увольнительные (Weekend Leave; все нерешённые и решённые за 30 дней, до 100 — BE-81) с 1-клик согласованием («Одобрить» / «Отклонить» через `PATCH /api/boarding/leave-requests/:id/status`). В перекличке — отметка «уехал / не уехал» за сегодня (`components/boarding/DepartureMark.tsx`), вкладка «История отъездов» с фильтрами по датам и классу и выгрузкой в Excel (`DepartureHistory.tsx`, BE-285; макет — Figma, узел `74:6966`). |
| **ImportMeshGradesModal** | [ImportMeshGradesModal.tsx](../admin-web/src/components/ImportMeshGradesModal.tsx) | Модальное окно импорта ведомостей МЭШ: Drag-and-Drop загрузка CSV-файлов или ручная вставка текста, автоматический парсинг формата `Класс, ФИО, Предмет, Оценки с весами, Период`, интерактивная таблица предпросмотра сопоставленных учеников и кнопка пакетного импорта в `POST /api/admin/grades/import`. |
| **ScheduleView** | [ScheduleView.tsx](../admin-web/src/pages/ScheduleView.tsx) | Управление расписанием 24 параллелей гимназии (1–11), индивидуальные учебные планы (ИУП), сквозной поиск любого ученика по фамилии, карточки-аккордеоны, замена преподавателей, справочник предметов и матрица закрепления. |
| **CanteenView** | [features/canteen](../admin-web/src/features/canteen/CanteenView.tsx) | Столовая, три вкладки. «Календарь»: недели слева, таблица «приём пищи × день», «Редактировать» меняет одну неделю, «Добавить меню» расставляет готовые меню по очереди на период. «Блюда»: общий список с фото и переводом. «Готовые меню»: недельные шаблоны на той же таблице. Импорт меню из Excel. Прошедшие дни не правятся. На узком экране дни идут друг под другом. Макет — Figma, страница 08, узел `78:338`. |
| **UsersView** | [UsersView.tsx](../admin-web/src/features/users/UsersView.tsx) | Реестр пользователей: фильтры по ролям (в т.ч. «Сотрудники»; роль `STAFF` выбирается при создании и изменении учётки, при входе в панель `STAFF` видит только «Заявки», BE-76), активация/деактивация, модалка детального профиля, экспорт и импорт CSV. |
| **RequestsView** | [RequestsView.tsx](../admin-web/src/pages/RequestsView.tsx) | Сервисный Helpdesk: по умолчанию фильтр «Открытые» (новые и в работе), категория `OTHER` подписана «Другое»; карточки со статусом, приоритетом, категорией, описанием, автором и исполнителем (подписи RU/EN); исполнитель выбирается из активных STAFF, ADMIN и SUPERADMIN (AW-02); смена статусов, добавление заметок; у `COMPLETED`/`CANCELLED` кнопки статусов скрыты, отказ сервера показывается в тосте. `STAFF` (BE-76) видит только активную очередь (`GET /api/requests/active`), меняет статус и заметку (`PATCH /api/requests/:id/status`), без назначения исполнителя; остальные разделы скрыты, их данные не запрашиваются. Выбор экранов и маршрутов по роли — `src/access.ts`, тест `admin-web/tests/access.test.ts` (`npm test`). |
| **RatingsView** | [RatingsView.tsx](../admin-web/src/pages/RatingsView.tsx) | Карточки учителей: средняя «из 5» и число оценок по опубликованным отзывам (`features/ratings/summary.ts`), нажатие фильтрует таблицу; модерация отзывов. |
| **SurveysView** | [features/survey](../admin-web/src/features/survey/SurveysView.tsx) | СОП: опросы со сроками и статусом, редактор вопросов RU/EN с базовым набором, результаты по учителям, скрытие комментариев, открытие учителям, Excel. Макет — Figma, страница 08, узел `81:681` |
| **StatisticsSection** | [features/dashboard](../admin-web/src/features/dashboard/StatisticsSection.tsx) | Верх дашборда: фильтры, ключевые числа, заявки по неделям и категориям, заходы по дням, учителя; у каждого графика таблица и управление стрелками; Excel и PDF (BE-297, BE-298) |
| **AuditLogView** | [AuditLogView.tsx](../admin-web/src/pages/AuditLogView.tsx) | Журнал действий словами: когда, кто, что сделал, над чем, изменения. Фильтры по датам, пользователю, действию и разделу (на сервере), поиск по загруженным строкам, «Показать ещё», выгрузка в Excel, RU/EN. Макет — Figma, страница 08, узел `76:6799`. |

### 7.2. Локализация и мультиязычность
- Контекст [LanguageContext.tsx](../admin-web/src/context/LanguageContext.tsx) обеспечивает мгновенное переключение языка интерфейса (RU / EN) без перезагрузки страницы. В отдельных формах ещё остаются русские подписи в режиме EN.

## Изменения по аудиту от 21.12.2026

Состояния расписания и меню привязаны к дате школы, оценки — к пользователю и триместру. Для локального запуска передайте `--dart-define=API_BASE_URL=http://127.0.0.1:13000/api`.

## Изменения по аудиту интерфейса · партия 1

- Сервисы → Заявки → Мои заявки. Список автора загружается по 50 записей, показывает статус и последний ответ из notes. При раскрытии requestCommentsProvider читает GET /api/requests/:id/comments (до 100 ответов, старые первыми). Обновление перечитывает список и историю. «Новая заявка» открывает форму. После успешного POST новая запись первая.
- Профиль оставляет отсутствующие контакты пустыми в форме, неизвестные показатели обозначает прочерком. На главной обе карточки используют одно школьное время. Нет подставных новостей и историй.
- Повтор чтения очищает ошибку объявлений, историй, заданий и рейтингов. При завершении сеанса сбрасывается стек маршрутов. Столовая различает ограничение запросов и отсутствие сети.
- Панель открывает импорт МЭШ с пустым полем. Объявления общие для всех, текст передаётся без префикса аудитории. В демосводке убраны фиксированные сведения о заменах и пансионе.

Проверка 23.12.2026 на локальном стенде с демоданными и Flutter Web profile. На 320, 390, 768, 1024 и 1440 px в RU и EN сняты сводка, публикация, импорт, главная, профиль, заявки, история, ошибка объявлений, успешный повтор и лимит столовой. Заявка создана в приложении, два ответа добавлены через API администратора. Смоделированы 503 → 200, 429 с кэшем и 401 с возвратом на вход. В release локальный HTTP запрещён. Для этого стенда вместо --release нужен --profile.
