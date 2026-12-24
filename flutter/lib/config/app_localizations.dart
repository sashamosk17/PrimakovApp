import 'package:flutter/material.dart';

class AppLocalizations {
  final Locale locale;

  AppLocalizations(this.locale);

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        AppLocalizations(const Locale('ru', 'RU'));
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  static const Map<String, Map<String, String>> _localizedValues = {
    'ru': {
      // General
      'appName': 'Гимназия Примакова',
      'cancel': 'Отмена',
      'save': 'Сохранить',
      'delete': 'Удалить',
      'close': 'Закрыть',
      'retry': 'Повторить',
      'loginLocked': 'Вход временно закрыт: слишком много попыток.',
      'passwordAttemptsLocked': 'Слишком много попыток.',
      'retryIn': 'Повторите через {minutes} мин.',
      'retryLater': 'Повторите позже.',
      'showPassword': 'Показать пароль',
      'hidePassword': 'Скрыть пароль',
      'pickDate': 'Выбрать дату',
      'showOnMap': 'Показать на карте',
      'previousNews': 'Предыдущая новость',
      'nextNews': 'Следующая новость',
      'changeLanguage': 'Сменить язык',
      'changePhoto': 'Изменить фото профиля',
      'markDone': 'Выполнено',
      'homeworkOf': 'Домашнее задание',
      'starOf': 'Оценка {n} из 5',
      'loginInvalid': 'Неверный email или пароль.',
      'loginFailed': 'Не удалось войти. Повторите попытку.',
      'noConnection': 'Нет соединения с сервером. Проверьте интернет и повторите.',
      'currentPasswordWrong': 'Текущий пароль введён неверно.',
      'newPasswordSame': 'Новый пароль должен отличаться от текущего.',
      'passwordChangeFailed': 'Не удалось сменить пароль.',
      'accountIssuedBySchool': 'Нет аккаунта? Его выдаёт гимназия — обратитесь к классному руководителю или в IT-службу.',
      'loadFailed': 'Не удалось загрузить данные. Проверьте подключение и повторите.',
      'forcedPasswordChangeTitle': 'Задайте свой пароль',
      'forcedPasswordChangeHint': 'Вы вошли по временному паролю от гимназии. Чтобы продолжить, придумайте новый пароль — его будете знать только вы.',
      'changePasswordTitle': 'Смена пароля',
      'changePasswordHint': 'Введите текущий пароль и новый дважды для подтверждения.',
      'currentPassword': 'Текущий пароль',
      'newPassword': 'Новый пароль',
      'confirmNewPassword': 'Повторите новый пароль',
      'enterCurrentPassword': 'Введите текущий пароль',
      'passwordRules': 'Не короче 10 символов, заглавная и строчная латинские буквы и цифра.',
      'passwordTooShort': 'Пароль должен быть не короче 10 символов',
      'passwordTooLong': 'Пароль должен быть не длиннее 72 символов',
      'passwordNeedsUppercase': 'Добавьте заглавную латинскую букву',
      'passwordNeedsLowercase': 'Добавьте строчную латинскую букву',
      'passwordNeedsDigit': 'Добавьте цифру',
      'passwordChanged': 'Пароль изменён',
      'saveAndContinue': 'Сохранить и продолжить',
      'temporaryPasswordExpired': 'Срок временного пароля истёк. Обратитесь в IT-службу гимназии за новым.',
      'error': 'Ошибка',
      'success': 'Успешно',
      'loading': 'Загрузка...',
      'all': 'Все',

      // Roles
      'roleStudent': 'Ученик',
      'roleTeacher': 'Учитель',
      'roleStaff': 'Сотрудник',
      'roleAdmin': 'Администратор',
      'roleSuperadmin': 'Директорат',

      // Bottom Nav
      'navHome': 'Главная',
      'navSchedule': 'Расписание',
      'navServices': 'Сервисы',
      'navProfile': 'Профиль',

      // Auth
      'loginTitle': 'Вход в гимназию',
      'loginSubtitle': 'Корпоративный портал гимназистов и преподавателей',
      'email': 'Корпоративный Email',
      'password': 'Пароль',
      'loginButton': 'Войти в систему',
      'registerButton': 'Зарегистрироваться',
      'forgotPassword': 'Забыли пароль?',
      'dontHaveAccount': 'Нет аккаунта?',
      'alreadyHaveAccount': 'Уже есть аккаунт?',
      'firstName': 'Имя',
      'lastName': 'Фамилия',
      'chooseRole': 'Выберите роль',

      // Home Screen & Day Glance
      'greetingMorning': 'Доброе утро',
      'greetingAfternoon': 'Добрый день',
      'greetingEvening': 'Добрый вечер',
      'todaySchedule': 'Расписание на сегодня',
      'viewAllSchedule': 'Все расписание →',
      'upcomingDeadlines': 'Ближайшие дедлайны',
      'schoolNews': 'Новости гимназии',
      'readMore': 'Читать полностью',
      'collapse': 'Свернуть',
      'openNews': 'Открыть',
      'stories': 'Истории гимназии',
      'badgeNow': 'СЕЙЧАС',
      'badgeWeekend': 'ВЫХОДНОЙ',
      'badgeDay': 'ДЕНЬ',
      'badgeSoon': 'СКОРО УРОК',
      'badgeInProgress': 'ИДЕТ УРОК',
      'badgeBreak': 'ПЕРЕМЕНА',
      'badgeFinished': 'УРОКИ ОКОНЧЕНЫ',
      'weekendTitle': 'Воскресенье • Отдых',
      'weekendSubtitle': 'Подготовьтесь к новой учебной неделе',
      'noLessonsTodayTitle': 'Нет уроков на сегодня',
      'freeSchedule': 'Свободный график • Отличного дня!',
      'schoolDayOver': 'Учебный день завершен',
      'goodJobToday': 'Отличная работа сегодня! Отдыхайте.',
      'academicGpa': 'Успеваемость и GPA',
      'weightedGpa': 'Средневзвешенный GPA',
      'cafeteriaBalance': 'Баланс питания',
      'quoteDay': 'Цитата дня',

      // Schedule Screen
      'schedule': 'Расписание',
      'noLessonsToday': 'В этот день уроков нет',
      'room': 'Кабинет',
      'floor': 'этаж',
      'teacher': 'Преподаватель',
      'homework': 'Домашнее задание',
      'noHomework': 'ДЗ не задано',
      'bellSchedule': 'Сетка звонков',
      'substituteLesson': 'Замена урока',
      'offlineBadge': 'Данные из офлайн-кэша',
      'syncNow': 'Обновить',

      // Deadlines
      'deadlines': 'Дедлайны',
      'allTasks': 'Все',
      'activeTasks': 'Активные',
      'completedTasks': 'Завершенные',
      'addDeadline': 'Добавить задачу',
      'title': 'Название задачи',
      'subject': 'Предмет',
      'dueDate': 'Срок сдачи',
      'priority': 'Приоритет',
      'urgent': 'Срочно',
      'high': 'Высокий',
      'medium': 'Средний',
      'low': 'Низкий',
      'emptyDeadlines': 'Все задачи выполнены! Отличная работа.',

      // Canteen
      'canteen': 'Столовая',
      'canteenMenu': 'Меню столовой',
      'todayMenu': 'Меню на сегодня',
      'breakfast': 'Завтрак',
      'lunch': 'Обед',
      'snack': 'Полдник',
      'dinner': 'Ужин',
      'calories': 'ккал',
      'protein': 'Белки',
      'fat': 'Жиры',
      'carbs': 'Углеводы',
      'portionWeight': 'г',
      'allergens': 'Аллергены',
      'vegetarian': 'Вегетарианское',
      'vegan': 'Веганское',
      'noMenuForDate': 'Меню на выбранную дату еще не опубликовано',

      // Boarding Life
      'boarding': 'Пансион Раздоры',
      'boardingLife': 'Пансион (Boarding Life)',
      'inCampus': 'В кампусе',
      'onLeave': 'На выезде',
      'eveningCheckin': 'Вечерняя перекличка',
      'imInDormitory': 'Я в корпусе',
      'leavePass': 'Заявление на выезд',
      'weekendPass': 'Выезд на выходные',

      // Houses
      'houseCup': 'Лига Домов (House Cup)',
      'houseNorth': 'Север',
      'houseSouth': 'Юг',
      'houseEast': 'Восток',
      'houseWest': 'Запад',
      'points': 'баллов',
      'leader': 'Лидер',
      'rank': 'Место',

      // Services
      'services': 'Кампусные сервисы',
      'itHelpdesk': 'IT-поддержка',
      'facilitiesHelpdesk': 'Хозяйственный ремонт',
      'cleaningService': 'Клининг аудиторий',
      'createTicket': 'Подать заявку',
      'teacherRatings': 'Рейтинг преподавателей',
      'campusDirectory': 'Навигатор кабинетов',
      'myTickets': 'Мои обращения',

      // Teacher Ratings
      'rateTeacher': 'Оценить учителя',
      'reviewHint': 'Поделитесь своим мнением',
      'reviewPrivacy': 'Учителя и другие ученики не увидят, кто написал отзыв',
      'score': 'Оценка',
      'comment': 'Комментарий',
      'submitRating': 'Отправить отзыв',

      // Profile & Settings
      'profile': 'Профиль',
      'settings': 'Настройки',
      'appearance': 'Оформление',
      'darkMode': 'Темная тема',
      'lightMode': 'Светлая тема',
      'language': 'Язык',
      'appLanguage': 'Язык интерфейса',
      'selectedLanguage': 'Русский',
      'chooseLanguage': 'Выберите язык',
      'contacts': 'Контакты',
      'phone': 'Телефон',
      'telegram': 'Telegram',
      'corporateEmail': 'Корпоративная почта',
      'emailBoundMsg': 'Корпоративная почта привязана к аккаунту',
      'twoFactorAuth': 'Двухфакторная аутентификация',
      'activeSessions': 'Активные сессии',
      'publicProfile': 'Мой публичный профиль',
      'editProfile': 'Редактировать профиль',
      'changePassword': 'Сменить пароль',
      'helpAndSupport': 'Помощь и поддержка',
      'curator': 'Академический куратор',
      'documentsAndRegulations': 'Документы и регламенты',
      'notifications': 'Уведомления',
      'aboutApp': 'О приложении',
      'version': 'Версия',
      'licenses': 'Лицензии',
      'privacyPolicy': 'Политика конфиденциальности',
      'logout': 'Выйти из профиля',
      'confirmLogout': 'Вы уверены, что хотите выйти из приложения?',
      'birthDate': 'Дата рождения',
      'yearsOld': 'лет',
      'studentGpa': 'Средний балл',
      'attendance': 'Посещаемость',
      'deadlinesDone': 'Сдано дедлайнов',
      'deadlinesPending': 'В процессе',
      'devicesOnline': 'устройства в сети',
      'twoFactorSubtitle': 'Дополнительная защита аккаунта',
      'twoFactorEnabledMsg': '2FA успешно включена',
      'twoFactorDisabledMsg': '2FA выключена',
      'twoFactorErrorMsg': 'Ошибка переключения 2FA',
      'adminPanel': 'Панель администратора (Web)',
      'adminPanelSubtitle': 'Управление пользователями, контентом и заявками',
      'cannotOpenWebPanel': 'Не удалось открыть веб-панель',
      'publicProfileSubtitle': 'Контакты, расписание и как вас видят в справочнике',
      'editProfileSubtitle': 'Контакты, дата рождения, личные данные',
      'changePasswordSubtitle': 'Обновить пароль доступа',
      'helpAndSupportSubtitle': 'Куратор, техническая поддержка, контакты',
      'documentsAndRegulationsSubtitle': 'Устав, правила, заказ справок',
      'aboutAppSubtitle': 'Версия • Лицензии',
      'aboutAppDescription': 'Информационная система управления учебным процессом АНОО «Гимназия им. Е.М. Примакова».',
      'confirmLogoutTitle': 'Выход из аккаунта',
      'russian': 'Русский',
      'english': 'English',
      'gymnasist': 'Гимназист',
      'mySchedule': 'Мое расписание',
      'allLessons': 'Все уроки',
      'nextLesson': 'Следующий урок',
      'untilFirstLesson': 'До первого урока',
      'untilLessonEnd': 'До конца урока',
      'minutesShort': 'мин',
      'lessThanMinute': 'менее минуты',
      'bigRecess': 'Большая перемена',
      'canteenMenuNav': 'Меню столовой',
      'activeDeadlinesCount': 'активных дедлайна',
      'allTasksDone': 'Все задания выполнены',
      'checkDeadlines': 'Проверить',
      'activeTasksCount': 'активных задачи',
      'noTasksToday': 'Заданий нет',
      'progress': 'Прогресс',
      'cafeteria': 'Столовая',
      'balance': 'Баланс',
      'quoteThought': 'МЫСЛЬ ДНЯ',
      'gpaPerformance': 'Успеваемость и GPA',
      'medalCandidate': 'Претендент на медаль',
      'goodStudent': 'Хорошист',
      'currentGpa': 'Текущий средний балл',
      'gradeSimulator': 'Симулятор оценок',
      'calculator': 'Калькулятор',
      'boardingCampus': 'Пансион Примакова • Раздоры',
      'allServices': 'Все сервисы',
      'eveningCheckInTime': 'Вечерний Check-in (21:00)',
      'boardingDormPrompt': 'Геолокация не проверяется',
      'imInCampus': 'Самоотметка',
      'selfCheckSuccess': 'Самоотметка сохранена',
      'selfCheckFailed': 'Самоотметка не сохранена. Повторите попытку',
      'dayComplete': 'На сегодня уроков больше нет',
      'dayUnavailable': 'Расписание недоступно',
      'dayUpdating': 'Обновление…',
      'dayCached': 'Сохранённое расписание',
      'menuMissing': 'Меню пока нет',
      'menuUnavailable': 'Меню недоступно',
      'menuCached': 'Кеш',
      'takeLeave': 'Отпроситься',
      'noNews': 'Нет новостей',
      'welcome': 'Добро пожаловать!',
      'fillAllFields': 'Пожалуйста, заполните все поля',
      'passwordsDoNotMatch': 'Пароли не совпадают',
      'passwordMinLength': 'Пароль должен быть не менее 6 символов',
      'registration': 'Регистрация',
      'confirmPassword': 'Подтвердите пароль',
      'campusServices': 'Сервисы',
      'campusSearch': 'Поиск по гимназии',
      'peopleDirectoryLabel': 'Справочник',
      'campusHint': 'Поиск по имени, классу или роли...',
      'campusFilter': 'Открыть справочник с фильтрами',
      'campusResults': 'Результаты поиска',
      'campusError': 'Не удалось загрузить справочник',
      'campusEmpty': 'Ничего не найдено по запросу «{query}»',
      'campusAll': 'Все сервисы',
      'tileRequests': 'Заявки',
      'tileRequestsInfo': 'Обращения и помощь',
      'tileFood': 'Столовая',
      'tileFoodInfo': 'Меню и питание',
      'tileScheduleInfo': 'Уроки и звонки',
      'tileMap': 'Карта',
      'tileMapInfo': 'Кампус и кабинеты',
      'campusMapSearch': 'Поиск по кампусу',
      'campusMapNothing': 'Ничего не нашлось',
      'campusMapError': 'Не удалось открыть карту',
      'campusMapNotice': 'Схема. Дома вокруг © OpenStreetMap',
      'campusMapSemantics': 'Карта кампуса. Объект можно выбрать через поиск.',
      'campusMapRooms': 'Список кабинетов',
      'campusMapZoomIn': 'Приблизить',
      'campusMapZoomOut': 'Отдалить',
      'campusMapOverview': 'Показать весь кампус',
      'campusMapInside': 'Внутри',
      'campusEnterBuilding': 'Внутри здания',
      'campusLeaveBuilding': 'Вернуться к карте кампуса',
      'campusFloor': '{n} этаж',
      'campusPlanError': 'План этажа не загрузился',
      'campusRoomsOffline': 'Кабинеты не загрузились',
      'campusNoConnection': 'Нет связи с сервером. Проверьте интернет и повторите.',
      'campusServerBusy': 'Сервер не ответил. Попробуйте ещё раз чуть позже.',
      'campusRoomsStale': 'Не удалось обновить. Список мог устареть.',
      'campusDemo': 'демо',
      'campusDemoPlan': 'Демонстрационный план: помещения вымышлены',
      'campusDemoRoom': 'Вымышленное помещение на демонстрационном плане',
      'campusDemoRoute': 'Вымышленный маршрут, не идите по нему',
      'campusFrom': 'Отсюда',
      'campusTo': 'Сюда',
      'campusClosedPlace': 'Временно закрыто',
      'campusCapacity': 'Мест: {n}',
      'campusRoomMissing': 'Кабинета нет на плане',
      'campusRoute': 'Маршрут',
      'campusRouteClose': 'Закрыть маршрут',
      'campusRouteStop': 'К обзору маршрута',
      'campusRouteSwap': 'Поменять местами',
      'campusRouteFrom': 'Откуда',
      'campusRouteTo': 'Куда',
      'campusRouteVia': 'Остановка',
      'campusRouteFromHint': 'Откуда',
      'campusRouteToHint': 'Куда',
      'campusRouteViaHint': 'Через какое место',
      'campusRouteDropVia': 'Убрать остановку',
      'campusRoutePick': 'Нажмите на помещение на плане или на поле, чтобы найти его',
      'campusRoutePickTitle': 'Введите номер или название',
      'campusRoutePickHint': 'Например: «205», «библиотека», «2 этаж»',
      'campusRouteNoStairs': 'Без лестниц',
      'campusRouteStart': 'Начать',
      'campusRouteSummary': '≈ {m} м · {t} мин',
      'campusRouteStep': 'Этап {i} из {n}',
      'campusRoutePrevious': 'Назад',
      'campusRouteNext': 'Дальше',
      'campusRouteFinish': 'Готово',
      'campusRouteLoadError': 'Схема проходов не загрузилась',
      'campusRouteLoading': 'Загружается схема проходов',
      'campusRouteSame': 'Начало и конец совпадают',
      'campusRouteClosedPlace': 'Это место временно закрыто',
      'campusRouteClosedWay': 'Проход временно закрыт, другого пути нет',
      'campusRouteOnlyStairs': 'Без лестниц сюда не дойти',
      'campusRouteNone': 'Пути между этими местами нет на плане',
      'campusOutdoors': 'Улица',
      'campusStepStairsUp': 'По лестнице вверх, на {x} этаж',
      'campusStepStairsDown': 'По лестнице вниз, на {x} этаж',
      'campusStepLift': 'На лифте на {x} этаж',
      'campusStepExit': 'Выйдите на улицу',
      'campusStepEnter': 'Войдите: {x}',
      'campusStepStop': 'Остановка: {x}',
      'campusStepArrive': 'Идите до места: {x}',
      'lessonRoomNotOnMap': 'Кабинета пока нет на карте',
      'space_classroom': 'Кабинет',
      'space_lab': 'Лаборатория',
      'space_hall': 'Зал',
      'space_library': 'Библиотека',
      'space_canteen': 'Питание',
      'space_sport': 'Спорт',
      'space_office': 'Рабочий кабинет',
      'space_medical': 'Медпункт',
      'space_wc': 'Туалет',
      'space_common': 'Общее пространство',
      'space_corridor': 'Коридор',
      'space_stairs': 'Лестница',
      'space_lift': 'Лифт',
      'space_entrance': 'Вход',
      'space_service': 'Служебное помещение',
      'campusMapHideLabels': 'Скрыть подписи',
      'campusMapShowLabels': 'Показать подписи',
      'campusMapNothingHint': 'Попробуйте название корпуса, класс или занятие: «стадион», «5 класс», «бассейн»',
      'campusCategoryStudy': 'Учёба',
      'campusCategoryCommon': 'Общее пространство',
      'campusCategoryFood': 'Питание',
      'campusCategorySport': 'Спорт',
      'campusCategoryLiving': 'Проживание',
      'campusCategoryCampus': 'Образовательный центр',
      'tileAnnouncements': 'Объявления',
      'tileAnnouncementsInfo': 'События гимназии',
      'tileRatings': 'Рейтинги',
      'tileRatingsInfo': 'Отзывы и оценки',
      'tileGrades': 'Успеваемость',
      'tileGradesInfo': 'Оценки и GPA симулятор',
      'tileHouse': 'Кубок Домов',
      'tileHouseInfo': 'Лига Домов Примакова',
      'tileBoarding': 'Пансион',
      'tileBoardingInfo': 'Школа-пансион Раздоры',
      'campusStudent': 'Учащийся',
      'campusTeacher': 'Преподаватель',
      'campusAdmin': 'Администрация',
      'campusStaff': 'Сотрудник',
      'timetableCount': 'Уроков',
      'timetableEmpty': 'Нет уроков на эту дату',
      'timetableFloor': 'Этаж',
      'timetableRoom': 'Каб.',
      'timetableDetails': 'Смотрите материалы урока в электронном журнале.',
      'timetableDeadlines': 'Перейти в дедлайны',
      'timetableLive': 'ИДЕТ',
      'timetableHW': 'ДЗ',
      'timetableBreak': 'Большая перемена (20 мин)',
      'timetableMeal': 'В столовой свежая выпечка и горячие блюда',
      'storyNext': 'Следующая история',
      'storyPrevious': 'Предыдущая история',
      'storyPause': 'Приостановить',
      'storyResume': 'Продолжить',
      'storyLinkError': 'Не удалось открыть ссылку',
      'storyLinkInvalid': 'Некорректный адрес ссылки',
      'storyOfficial': 'Официальные истории',
      'storyMore': 'Узнать подробнее',
      'passwordRecoveryHelp': 'Обратитесь в IT-службу гимназии за временным паролем. При входе задайте новый пароль.',
    },
    'en': {
      // General
      'appName': 'Primakov Gymnasium',
      'cancel': 'Cancel',
      'save': 'Save',
      'delete': 'Delete',
      'close': 'Close',
      'retry': 'Retry',
      'loginLocked': 'Sign-in is temporarily closed: too many attempts.',
      'passwordAttemptsLocked': 'Too many attempts.',
      'retryIn': 'Try again in {minutes} min.',
      'retryLater': 'Try again later.',
      'showPassword': 'Show password',
      'hidePassword': 'Hide password',
      'pickDate': 'Pick a date',
      'showOnMap': 'Show on the map',
      'previousNews': 'Previous news',
      'nextNews': 'Next news',
      'changeLanguage': 'Change language',
      'changePhoto': 'Change profile photo',
      'markDone': 'Done',
      'homeworkOf': 'Homework',
      'starOf': 'Rating {n} of 5',
      'loginInvalid': 'Wrong email or password.',
      'loginFailed': 'Could not sign in. Try again.',
      'noConnection': 'No connection to the server. Check the internet and try again.',
      'currentPasswordWrong': 'The current password is wrong.',
      'newPasswordSame': 'The new password must differ from the current one.',
      'passwordChangeFailed': 'Could not change the password.',
      'accountIssuedBySchool': 'No account yet? The school issues accounts — contact your homeroom teacher or IT support.',
      'loadFailed': 'Could not load data. Check your connection and try again.',
      'forcedPasswordChangeTitle': 'Set your own password',
      'forcedPasswordChangeHint': 'You signed in with a temporary password issued by the school. Choose a new password to continue — only you will know it.',
      'changePasswordTitle': 'Change password',
      'changePasswordHint': 'Enter your current password and the new one twice to confirm.',
      'currentPassword': 'Current password',
      'newPassword': 'New password',
      'confirmNewPassword': 'Repeat new password',
      'enterCurrentPassword': 'Enter your current password',
      'passwordRules': 'At least 10 characters, upper and lower case Latin letters and a number.',
      'passwordTooShort': 'Password must be at least 10 characters',
      'passwordTooLong': 'Password must be at most 72 characters',
      'passwordNeedsUppercase': 'Add an uppercase Latin letter',
      'passwordNeedsLowercase': 'Add a lowercase Latin letter',
      'passwordNeedsDigit': 'Add a number',
      'passwordChanged': 'Password changed',
      'saveAndContinue': 'Save and continue',
      'temporaryPasswordExpired': 'Your temporary password has expired. Ask the school IT support for a new one.',
      'error': 'Error',
      'success': 'Success',
      'loading': 'Loading...',
      'all': 'All',

      // Roles
      'roleStudent': 'Student',
      'roleTeacher': 'Teacher',
      'roleStaff': 'Staff',
      'roleAdmin': 'Administrator',
      'roleSuperadmin': 'Directorate',

      // Bottom Nav
      'navHome': 'Home',
      'navSchedule': 'Schedule',
      'navServices': 'Services',
      'navProfile': 'Profile',

      // Auth
      'loginTitle': 'Sign In to Gymnasium',
      'loginSubtitle': 'Primakov School Student & Faculty Portal',
      'email': 'Corporate Email',
      'password': 'Password',
      'loginButton': 'Sign In',
      'registerButton': 'Create Account',
      'forgotPassword': 'Forgot password?',
      'dontHaveAccount': 'Don\'t have an account?',
      'alreadyHaveAccount': 'Already have an account?',
      'firstName': 'First Name',
      'lastName': 'Last Name',
      'chooseRole': 'Select Role',

      // Home Screen & Day Glance
      'greetingMorning': 'Good morning',
      'greetingAfternoon': 'Good afternoon',
      'greetingEvening': 'Good evening',
      'todaySchedule': 'Today\'s Schedule',
      'viewAllSchedule': 'View Schedule →',
      'upcomingDeadlines': 'Upcoming Deadlines',
      'schoolNews': 'Gymnasium News',
      'readMore': 'Read more',
      'collapse': 'Collapse',
      'openNews': 'Open',
      'stories': 'Campus Stories',
      'badgeNow': 'NOW',
      'badgeWeekend': 'WEEKEND',
      'badgeDay': 'DAY',
      'badgeSoon': 'LESSON SOON',
      'badgeInProgress': 'IN PROGRESS',
      'badgeBreak': 'RECESS',
      'badgeFinished': 'DAY OVER',
      'weekendTitle': 'Sunday • Rest Day',
      'weekendSubtitle': 'Prepare for the upcoming school week',
      'noLessonsTodayTitle': 'No lessons scheduled today',
      'freeSchedule': 'Free schedule • Have a wonderful day!',
      'schoolDayOver': 'Classes finished for today',
      'goodJobToday': 'Great work today! Enjoy your rest.',
      'academicGpa': 'Academic Records & GPA',
      'weightedGpa': 'Weighted GPA',
      'cafeteriaBalance': 'Meal Card Balance',
      'quoteDay': 'Quote of the Day',

      // Schedule Screen
      'schedule': 'Timetable',
      'noLessonsToday': 'No lessons scheduled for this day',
      'room': 'Room',
      'floor': 'floor',
      'teacher': 'Teacher',
      'homework': 'Homework',
      'noHomework': 'No homework assigned',
      'bellSchedule': 'Bell Schedule',
      'substituteLesson': 'Teacher Substitution',
      'offlineBadge': 'Offline cached data',
      'syncNow': 'Refresh',

      // Deadlines
      'deadlines': 'Deadlines',
      'allTasks': 'All',
      'activeTasks': 'Active',
      'completedTasks': 'Completed',
      'addDeadline': 'Add Task',
      'title': 'Task Title',
      'subject': 'Subject',
      'dueDate': 'Due Date',
      'priority': 'Priority',
      'urgent': 'Urgent',
      'high': 'High',
      'medium': 'Medium',
      'low': 'Low',
      'emptyDeadlines': 'All tasks completed! Great job.',

      // Canteen
      'canteen': 'Canteen',
      'canteenMenu': 'Canteen Menu',
      'todayMenu': 'Today\'s Menu',
      'breakfast': 'Breakfast',
      'lunch': 'Lunch',
      'snack': 'Afternoon Snack',
      'dinner': 'Dinner',
      'calories': 'kcal',
      'protein': 'Protein',
      'fat': 'Fat',
      'carbs': 'Carbs',
      'portionWeight': 'g',
      'allergens': 'Allergens',
      'vegetarian': 'Vegetarian',
      'vegan': 'Vegan',
      'noMenuForDate': 'Menu for selected date has not been published yet',

      // Boarding Life
      'boarding': 'Boarding Razdory',
      'boardingLife': 'Gymnasium Boarding Life',
      'inCampus': 'In Campus',
      'onLeave': 'On Leave',
      'eveningCheckin': 'Evening Roll Call',
      'imInDormitory': 'I am in Dormitory',
      'leavePass': 'Leave Pass Request',
      'weekendPass': 'Weekend Leave Pass',

      // Houses
      'houseCup': 'House Cup Tournament',
      'houseNorth': 'North',
      'houseSouth': 'South',
      'houseEast': 'East',
      'houseWest': 'West',
      'points': 'points',
      'leader': 'Leader',
      'rank': 'Rank',

      // Services
      'services': 'Campus Services',
      'itHelpdesk': 'IT Support',
      'facilitiesHelpdesk': 'Facilities & Repairs',
      'cleaningService': 'Room Cleaning',
      'createTicket': 'Submit Request',
      'teacherRatings': 'Teacher Feedback',
      'campusDirectory': 'Campus Room Directory',
      'myTickets': 'My Service Tickets',

      // Teacher Ratings
      'rateTeacher': 'Rate Teacher',
      'reviewHint': 'Share your opinion',
      'reviewPrivacy': 'Teachers and other students will not see who wrote the review',
      'score': 'Score',
      'comment': 'Comment',
      'submitRating': 'Submit Feedback',

      // Profile & Settings
      'profile': 'Profile',
      'settings': 'Settings',
      'appearance': 'Appearance',
      'darkMode': 'Dark Theme',
      'lightMode': 'Light Theme',
      'language': 'Language',
      'appLanguage': 'App Language',
      'selectedLanguage': 'English',
      'chooseLanguage': 'Select Language',
      'contacts': 'Contacts',
      'phone': 'Phone',
      'telegram': 'Telegram',
      'corporateEmail': 'Corporate Email',
      'emailBoundMsg': 'Corporate email is linked to your account',
      'twoFactorAuth': 'Two-Factor Authentication',
      'activeSessions': 'Active Sessions',
      'publicProfile': 'My Public Profile',
      'editProfile': 'Edit Profile',
      'changePassword': 'Change Password',
      'helpAndSupport': 'Help & Support',
      'curator': 'Academic Curator',
      'documentsAndRegulations': 'Documents & Policies',
      'notifications': 'Notifications',
      'aboutApp': 'About Application',
      'version': 'Version',
      'licenses': 'Licenses',
      'privacyPolicy': 'Privacy Policy',
      'logout': 'Sign Out',
      'confirmLogout': 'Are you sure you want to log out of the application?',
      'birthDate': 'Date of Birth',
      'yearsOld': 'y.o.',
      'studentGpa': 'GPA',
      'attendance': 'Attendance',
      'deadlinesDone': 'Completed deadlines',
      'deadlinesPending': 'In progress',
      'devicesOnline': 'devices online',
      'twoFactorSubtitle': 'Additional account security',
      'twoFactorEnabledMsg': '2FA enabled successfully',
      'twoFactorDisabledMsg': '2FA disabled',
      'twoFactorErrorMsg': '2FA toggle error',
      'adminPanel': 'Administrator Panel (Web)',
      'adminPanelSubtitle': 'Manage users, content and requests',
      'cannotOpenWebPanel': 'Failed to open web panel',
      'publicProfileSubtitle': 'Contacts, schedule and directory visibility',
      'editProfileSubtitle': 'Contacts, birth date, personal info',
      'changePasswordSubtitle': 'Update access password',
      'helpAndSupportSubtitle': 'Curator, technical support, contacts',
      'documentsAndRegulationsSubtitle': 'Charter, rules, certificate requests',
      'aboutAppSubtitle': 'Version • Licenses',
      'aboutAppDescription': 'Academic information and management system of Primakov Gymnasium.',
      'confirmLogoutTitle': 'Sign Out',
      'russian': 'Russian',
      'english': 'English',
      'gymnasist': 'Gymnasium Student',
      'mySchedule': 'My Schedule',
      'allLessons': 'All Lessons',
      'nextLesson': 'Next Lesson',
      'untilFirstLesson': 'Until first lesson',
      'untilLessonEnd': 'Until lesson end',
      'minutesShort': 'min',
      'lessThanMinute': 'less than a minute',
      'bigRecess': 'Recess',
      'canteenMenuNav': 'Canteen Menu',
      'activeDeadlinesCount': 'active deadlines',
      'allTasksDone': 'All tasks completed',
      'checkDeadlines': 'Review',
      'activeTasksCount': 'active tasks',
      'noTasksToday': 'No tasks',
      'progress': 'Progress',
      'cafeteria': 'Canteen',
      'balance': 'Balance',
      'quoteThought': 'QUOTE OF THE DAY',
      'gpaPerformance': 'Academic Records & GPA',
      'medalCandidate': 'Honors Candidate',
      'goodStudent': 'Good Standing',
      'currentGpa': 'Current GPA',
      'gradeSimulator': 'Grade Simulator',
      'calculator': 'Calculator',
      'boardingCampus': 'Primakov Boarding • Razdory',
      'allServices': 'All Services',
      'eveningCheckInTime': 'Evening Check-in (21:00)',
      'boardingDormPrompt': 'Location is not verified',
      'imInCampus': 'Self check-in',
      'selfCheckSuccess': 'Self check-in recorded',
      'selfCheckFailed': 'Check-in failed. Try again',
      'dayComplete': 'No more lessons today',
      'dayUnavailable': 'Schedule unavailable',
      'dayUpdating': 'Updating…',
      'dayCached': 'Saved schedule',
      'menuMissing': 'Menu not published',
      'menuUnavailable': 'Menu unavailable',
      'menuCached': 'Cached',
      'takeLeave': 'Request Leave',
      'noNews': 'No announcements',
      'welcome': 'Welcome!',
      'fillAllFields': 'Please fill in all fields',
      'passwordsDoNotMatch': 'Passwords do not match',
      'passwordMinLength': 'Password must be at least 6 characters',
      'registration': 'Registration',
      'confirmPassword': 'Confirm Password',
      'campusServices': 'Services',
      'campusSearch': 'School search',
      'peopleDirectoryLabel': 'Directory',
      'campusHint': 'Search by name, class or role',
      'campusFilter': 'Open directory with filters',
      'campusResults': 'Search results',
      'campusError': 'Could not load directory',
      'campusEmpty': 'No results for “{query}”',
      'campusAll': 'All services',
      'tileRequests': 'Requests',
      'tileRequestsInfo': 'Support and help',
      'tileFood': 'Cafeteria',
      'tileFoodInfo': 'Menu and meals',
      'tileScheduleInfo': 'Lessons and bells',
      'tileMap': 'Map',
      'tileMapInfo': 'Campus and rooms',
      'campusMapSearch': 'Search the campus',
      'campusMapNothing': 'Nothing found',
      'campusMapError': 'Could not open the map',
      'campusMapNotice': 'Schematic. Nearby houses © OpenStreetMap',
      'campusMapSemantics': 'Campus map. Use search to choose a place.',
      'campusMapRooms': 'Room list',
      'campusMapZoomIn': 'Zoom in',
      'campusMapZoomOut': 'Zoom out',
      'campusMapOverview': 'Show the whole campus',
      'campusMapInside': 'Inside',
      'campusEnterBuilding': 'Go inside',
      'campusLeaveBuilding': 'Back to the campus map',
      'campusFloor': 'Floor {n}',
      'campusPlanError': 'The floor plan did not load',
      'campusRoomsOffline': 'Rooms did not load',
      'campusNoConnection': 'No connection to the server. Check your internet and try again.',
      'campusServerBusy': 'The server did not answer. Please try again a little later.',
      'campusRoomsStale': 'Could not refresh. The list may be out of date.',
      'campusDemo': 'demo',
      'campusDemoPlan': 'Demo plan: the rooms are made up',
      'campusDemoRoom': 'A made-up room on a demo plan',
      'campusDemoRoute': 'Demo route: do not follow it',
      'campusFrom': 'From here',
      'campusTo': 'To here',
      'campusClosedPlace': 'Temporarily closed',
      'campusCapacity': 'Seats: {n}',
      'campusRoomMissing': 'This room is not on the plan',
      'campusRoute': 'Route',
      'campusRouteClose': 'Close the route',
      'campusRouteStop': 'Back to the route',
      'campusRouteSwap': 'Swap',
      'campusRouteFrom': 'From',
      'campusRouteTo': 'To',
      'campusRouteVia': 'Stop',
      'campusRouteFromHint': 'Where from',
      'campusRouteToHint': 'Where to',
      'campusRouteViaHint': 'Which place to pass',
      'campusRouteDropVia': 'Remove the stop',
      'campusRoutePick': 'Tap a room on the plan, or tap the field to search',
      'campusRoutePickTitle': 'Enter a number or a name',
      'campusRoutePickHint': 'For example: “205”, “library”, “floor 2”',
      'campusRouteNoStairs': 'Avoid stairs',
      'campusRouteStart': 'Start',
      'campusRouteSummary': '≈ {m} m · {t} min',
      'campusRouteStep': 'Step {i} of {n}',
      'campusRoutePrevious': 'Back',
      'campusRouteNext': 'Next',
      'campusRouteFinish': 'Done',
      'campusRouteLoadError': 'The route map did not load',
      'campusRouteLoading': 'Loading the route map',
      'campusRouteSame': 'The start and the end are the same',
      'campusRouteClosedPlace': 'This place is temporarily closed',
      'campusRouteClosedWay': 'The way is temporarily closed and there is no other',
      'campusRouteOnlyStairs': 'You cannot get there without stairs',
      'campusRouteNone': 'The plan has no way between these places',
      'campusOutdoors': 'Outdoors',
      'campusStepStairsUp': 'Take the stairs up to floor {x}',
      'campusStepStairsDown': 'Take the stairs down to floor {x}',
      'campusStepLift': 'Take the lift to floor {x}',
      'campusStepExit': 'Go outside',
      'campusStepEnter': 'Enter {x}',
      'campusStepStop': 'Stop: {x}',
      'campusStepArrive': 'Walk to {x}',
      'lessonRoomNotOnMap': 'This room is not on the map yet',
      'space_classroom': 'Classroom',
      'space_lab': 'Laboratory',
      'space_hall': 'Hall',
      'space_library': 'Library',
      'space_canteen': 'Food',
      'space_sport': 'Sports',
      'space_office': 'Office',
      'space_medical': 'First aid',
      'space_wc': 'Toilet',
      'space_common': 'Common area',
      'space_corridor': 'Corridor',
      'space_stairs': 'Stairs',
      'space_lift': 'Lift',
      'space_entrance': 'Entrance',
      'space_service': 'Staff only',
      'campusMapHideLabels': 'Hide labels',
      'campusMapShowLabels': 'Show labels',
      'campusMapNothingHint': 'Try a building, a grade or an activity: “stadium”, “grade 5”, “pool”',
      'campusCategoryStudy': 'Study',
      'campusCategoryCommon': 'Common space',
      'campusCategoryFood': 'Food',
      'campusCategorySport': 'Sport',
      'campusCategoryLiving': 'Residence',
      'campusCategoryCampus': 'Education centre',
      'tileAnnouncements': 'News',
      'tileAnnouncementsInfo': 'School events',
      'tileRatings': 'Ratings',
      'tileRatingsInfo': 'Reviews and ratings',
      'tileGrades': 'Grades',
      'tileGradesInfo': 'Grades and GPA simulator',
      'tileHouse': 'House Cup',
      'tileHouseInfo': 'Primakov House League',
      'tileBoarding': 'Boarding',
      'tileBoardingInfo': 'Razdory boarding school',
      'campusStudent': 'Student',
      'campusTeacher': 'Teacher',
      'campusAdmin': 'Administration',
      'campusStaff': 'Staff',
      'timetableCount': 'Lessons',
      'timetableEmpty': 'No lessons on this date',
      'timetableFloor': 'Floor',
      'timetableRoom': 'Room',
      'timetableDetails': 'See the lesson materials in the gradebook.',
      'timetableDeadlines': 'Open deadlines',
      'timetableLive': 'LIVE',
      'timetableHW': 'HW',
      'timetableBreak': 'Long break (20 min)',
      'timetableMeal': 'Fresh pastries and hot food in the cafeteria',
      'storyNext': 'Next story',
      'storyPrevious': 'Previous story',
      'storyPause': 'Pause',
      'storyResume': 'Resume',
      'storyLinkError': 'Could not open link',
      'storyLinkInvalid': 'Invalid link',
      'storyOfficial': 'Official stories',
      'storyMore': 'Read more',
      'passwordRecoveryHelp': 'Contact the school IT support team for a temporary password. Set a new password when you sign in.',
    },
  };

  String translate(String key) {
    final langCode = locale.languageCode.toLowerCase();
    return _localizedValues[langCode]?[key] ??
        _localizedValues['ru']?[key] ??
        key;
  }

  /// «Слишком много попыток» и сколько ждать; без срока от сервера минуты не выдумываются.
  String locked(String key, int? minutes) =>
      '${translate(key)} ${minutes == null ? translate('retryLater') : translate('retryIn').replaceFirst('{minutes}', '$minutes')}';

  // Getters for convenience
  String get appName => translate('appName');
  String get cancel => translate('cancel');
  String get save => translate('save');
  String get delete => translate('delete');
  String get close => translate('close');
  String get retry => translate('retry');
  String get accountIssuedBySchool => translate('accountIssuedBySchool');
  String get loadFailed => translate('loadFailed');
  String get forcedPasswordChangeTitle => translate('forcedPasswordChangeTitle');
  String get forcedPasswordChangeHint => translate('forcedPasswordChangeHint');
  String get changePasswordTitle => translate('changePasswordTitle');
  String get changePasswordHint => translate('changePasswordHint');
  String get currentPassword => translate('currentPassword');
  String get newPassword => translate('newPassword');
  String get confirmNewPassword => translate('confirmNewPassword');
  String get enterCurrentPassword => translate('enterCurrentPassword');
  String get passwordRules => translate('passwordRules');
  String get passwordTooShort => translate('passwordTooShort');
  String get passwordTooLong => translate('passwordTooLong');
  String get passwordNeedsUppercase => translate('passwordNeedsUppercase');
  String get passwordNeedsLowercase => translate('passwordNeedsLowercase');
  String get passwordNeedsDigit => translate('passwordNeedsDigit');
  String get passwordsDoNotMatch => translate('passwordsDoNotMatch');
  String get passwordChanged => translate('passwordChanged');
  String get saveAndContinue => translate('saveAndContinue');
  String get temporaryPasswordExpired => translate('temporaryPasswordExpired');
  String get error => translate('error');
  String get success => translate('success');
  String get loading => translate('loading');
  String get all => translate('all');

  String get navHome => translate('navHome');
  String get navSchedule => translate('navSchedule');
  String get navServices => translate('navServices');
  String get navProfile => translate('navProfile');

  String get loginTitle => translate('loginTitle');
  String get loginSubtitle => translate('loginSubtitle');
  String get email => translate('email');
  String get password => translate('password');
  String get loginButton => translate('loginButton');
  String get registerButton => translate('registerButton');

  String get todaySchedule => translate('todaySchedule');
  String get noLessonsToday => translate('noLessonsToday');
  String get room => translate('room');
  String get floor => translate('floor');
  String get teacher => translate('teacher');
  String get homework => translate('homework');

  String get deadlines => translate('deadlines');
  String get canteen => translate('canteen');
  String get boarding => translate('boarding');
  String get houseCup => translate('houseCup');
  String get services => translate('services');
  String get settings => translate('settings');
  String get language => translate('language');
  String get logout => translate('logout');
  String get appearance => translate('appearance');
  String get darkMode => translate('darkMode');
  String get lightMode => translate('lightMode');
  String get roleStudent => translate('roleStudent');
  String get roleTeacher => translate('roleTeacher');
  String get roleStaff => translate('roleStaff');
  String get roleAdmin => translate('roleAdmin');
  String get roleSuperadmin => translate('roleSuperadmin');
  String get confirmLogoutTitle => translate('confirmLogoutTitle');
  String get confirmLogout => translate('confirmLogout');
  String get appLanguage => translate('appLanguage');
  String get chooseLanguage => translate('chooseLanguage');
  String get russian => translate('russian');
  String get english => translate('english');
  String get birthDate => translate('birthDate');
  String get phone => translate('phone');
  String get telegram => translate('telegram');
  String get corporateEmail => translate('corporateEmail');
  String get twoFactorAuth => translate('twoFactorAuth');
  String get activeSessions => translate('activeSessions');
  String get publicProfile => translate('publicProfile');
  String get editProfile => translate('editProfile');
  String get changePassword => translate('changePassword');
  String get helpAndSupport => translate('helpAndSupport');
  String get documentsAndRegulations => translate('documentsAndRegulations');
  String get aboutApp => translate('aboutApp');
  String get schoolNews => translate('schoolNews');
  String get readMore => translate('readMore');
  String get collapse => translate('collapse');
  String get openNews => translate('openNews');
  String get badgeNow => translate('badgeNow');
  String get badgeWeekend => translate('badgeWeekend');
  String get badgeDay => translate('badgeDay');
  String get badgeSoon => translate('badgeSoon');
  String get badgeInProgress => translate('badgeInProgress');
  String get badgeBreak => translate('badgeBreak');
  String get badgeFinished => translate('badgeFinished');
  String get weekendTitle => translate('weekendTitle');
  String get weekendSubtitle => translate('weekendSubtitle');
  String get noLessonsTodayTitle => translate('noLessonsTodayTitle');
  String get freeSchedule => translate('freeSchedule');
  String get schoolDayOver => translate('schoolDayOver');
  String get goodJobToday => translate('goodJobToday');
  String get quoteDay => translate('quoteDay');
  String get quoteThought => translate('quoteThought');
  String get gpaPerformance => translate('gpaPerformance');
  String get mySchedule => translate('mySchedule');
  String get allLessons => translate('allLessons');
  String get welcome => translate('welcome');
  String get registration => translate('registration');
  String get forgotPassword => translate('forgotPassword');
  String get dontHaveAccount => translate('dontHaveAccount');
  String get alreadyHaveAccount => translate('alreadyHaveAccount');
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) => ['ru', 'en'].contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async {
    return AppLocalizations(locale);
  }

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => true;
}
