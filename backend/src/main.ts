// Load environment variables FIRST, before any other imports
import dotenv from "dotenv";
import path from "path";
import fs from "fs";

// Load .env from the project root (dist/main.js runs from backend/ directory)
const envPath = path.join(__dirname, '..', '.env');
dotenv.config({ path: envPath });

import express from "express";
import cors from "cors";
import { securityHeaders } from "./presentation/middleware/securityHeaders";
import { authRoutes } from "./presentation/routes/authRoutes";
import { scheduleRoutes } from "./presentation/routes/scheduleRoutes";
import { deadlineRoutes } from "./presentation/routes/deadlineRoutes";
import { ratingRoutes } from "./presentation/routes/ratingRoutes";
import { storyRoutes } from "./presentation/routes/storyRoutes";
import { XlsxSpreadsheet } from "./infrastructure/spreadsheet/XlsxSpreadsheet";
import { mediaRoutes } from "./presentation/routes/mediaRoutes";
import { FileMediaStorage } from "./infrastructure/storage/FileMediaStorage";
import { getPublicBaseUrl, getDishPhotoDir, getStoryMusicDir } from "./infrastructure/config/uploads";
import { PurgeUnusedStoryMusicUseCase } from "./application/story/PurgeUnusedStoryMusicUseCase";
import { quoteRoutes } from "./presentation/routes/quoteRoutes";
import { announcementRoutes } from "./presentation/routes/announcementRoutes";
import { roomRoutes } from "./presentation/routes/roomRoutes";
import { campusRoutes } from "./presentation/routes/campusRoutes";
import { requestRoutes } from "./presentation/routes/requestRoutes";
import { canteenRoutes } from "./presentation/routes/canteenRoutes";
import { userRoutes } from "./presentation/routes/userRoutes";
import { adminRoutes } from "./presentation/routes/adminRoutes";
import { gradeRoutes } from "./presentation/routes/gradeRoutes";
import { houseRoutes } from "./presentation/routes/houseRoutes";
import { boardingRoutes } from "./presentation/routes/boardingRoutes";
import { notificationRoutes } from "./presentation/routes/notificationRoutes";
import { healthRoutes } from "./presentation/routes/healthRoutes";
import { versionRoutes } from "./presentation/routes/versionRoutes";
import { getAppVersion, getMinAppVersion } from "./infrastructure/config/appVersion";
import { apiNotFound } from "./presentation/middleware/apiNotFound";
import { errorHandlerMiddleware } from "./presentation/middleware/errorHandlerMiddleware";
import { countPendingAudits, trackPendingMutations, waitForPendingAudits } from "./presentation/middleware/auditMiddleware";
import { accessDeniedLogger } from "./presentation/middleware/accessDeniedLogger";
import { jsonBodyParser } from "./presentation/middleware/jsonBodyParser";
import { sessionGuard } from "./presentation/middleware/sessionGuardMiddleware";
import { rejectMalformedUrl } from "./presentation/middleware/malformedUrlMiddleware";
import { sanitizeInput } from "./presentation/middleware/sanitizationMiddleware";
import { createDatabasePool, closeDatabasePool } from "./infrastructure/config/database";
import { runMigrations } from "./infrastructure/database/migrations/migrationRunner";
import { getAuditRetentionDays, getDeletedUserRetentionDays, getNotificationRetentionDays, getReviewRetentionDays, isDemoMode, validateEnvironment } from "./infrastructure/config/validateEnv";
import { getBoardingHours, getCampusZone } from "./infrastructure/config/boardingConfig";
import { getTrustProxySetting } from "./infrastructure/config/trustProxy";
import { DEMO_PASSWORD } from "./infrastructure/database/demo/demoPassword";
import { checkNoDemoPasswords } from "./application/auth/DemoPasswordGuard";
import { assertCorsConfig, corsConfig } from "./infrastructure/config/cors";
import { createGeneralRateLimiter, createUserRateLimiter } from "./presentation/middleware/generalRateLimiter";
import { createGracefulShutdown } from "./infrastructure/config/gracefulShutdown";
import { registerProcessErrorHandlers } from "./infrastructure/config/processErrorHandlers";
import {
  PostgresUserRepository,
  PostgresSessionRepository,
  PostgresScheduleRepository,
  PostgresDeadlineRepository,
  PostgresRatingRepository,
  PostgresStoryRepository,
  PostgresQuoteRepository,
  PostgresAnnouncementRepository,
  PostgresRoomRepository,
  PostgresIndoorMapRepository,
  PostgresRequestRepository,
  PostgresCanteenMenuRepository,
  PostgresSubjectRepository,
  PostgresDeadlineNotificationLogRepository,
  PostgresNotificationPreferencesRepository,
  PostgresUserNotificationRepository,
  PostgresGradeRepository,
  PostgresHouseRepository,
  PostgresBoardingRepository,
  PostgresAuditRepository,
} from "./infrastructure/database/postgres";
import { MockPushNotificationService } from "./infrastructure/external-services/MockPushNotificationService";
import { ProcessDeadlineNotificationsUseCase } from "./application/deadline/ProcessDeadlineNotificationsUseCase";
import { DeadlineNotificationWorker } from "./application/deadline/DeadlineNotificationWorker";
import { ServiceDeskSLAWorker } from "./application/request/ServiceDeskSLAWorker";
import { BoardingCurfewWorker } from "./application/boarding/BoardingCurfewWorker";
import { LeaveRequestExpiryWorker } from "./application/boarding/LeaveRequestExpiryWorker";
import { DataRetentionWorker } from "./application/audit/DataRetentionWorker";
import { PurgeExpiredAuditLogsUseCase } from "./application/audit/PurgeExpiredAuditLogsUseCase";
import { PurgeExpiredRatingsUseCase } from "./application/rating/PurgeExpiredRatingsUseCase";
import { PurgeInactiveSessionsUseCase } from "./application/user/PurgeInactiveSessionsUseCase";
import { PurgeDeletedUsersUseCase } from "./application/user/PurgeDeletedUsersUseCase";
import { CreateNotificationsUseCase } from "./application/notification/CreateNotificationsUseCase";
import { NotifyLeaveDecisionUseCase } from "./application/notification/NotifyLeaveDecisionUseCase";
import { NotifySubstitutionUseCase } from "./application/notification/NotifySubstitutionUseCase";
import { PurgeExpiredNotificationsUseCase } from "./application/notification/PurgeExpiredNotificationsUseCase";
import { maskPath } from "./shared/maskPath";
import { describeError } from "./shared/describeError";
import { PdfReport } from "./infrastructure/report/PdfReport";
import { PostgresStatisticsRepository } from "./infrastructure/database/postgres/PostgresStatisticsRepository";
import { statisticsRoutes } from "./presentation/routes/statisticsRoutes";
import { addDaysToDateKey, moscowDateKey } from "./shared/utils/moscowTime";
import { PostgresSurveyRepository } from "./infrastructure/database/postgres/PostgresSurveyRepository";
import { surveyRoutes } from "./presentation/routes/surveyRoutes";
import { PostgresCanteenPlanRepository } from "./infrastructure/database/postgres/PostgresCanteenPlanRepository";
import { PostgresDishRepository } from "./infrastructure/database/postgres/PostgresDishRepository";
import { PurgeUnusedDishPhotosUseCase } from "./application/canteen/PurgeUnusedDishPhotosUseCase";

/** Дашборд показывает период до 366 дней; старше заходы не нужны. */
const ACTIVITY_RETENTION_DAYS = 400;

async function startServer() {
  try {
    console.log("Validating environment configuration...");
    validateEnvironment();
    assertCorsConfig();

    console.log("Initializing database connection...");
    const pool = await createDatabasePool();

    console.log("Running database migrations...");
    await runMigrations(pool);

    console.log("Creating repository instances...");
    const userRepository = new PostgresUserRepository(pool);
    const sessionRepository = new PostgresSessionRepository(pool);

    // BE-08: в production не стартуем, если у учёток остался демо-пароль
    const demoGuard = await checkNoDemoPasswords(userRepository, isDemoMode(), DEMO_PASSWORD);
    if (demoGuard.isFailure) {
      throw new Error(demoGuard.error);
    }
    if (isDemoMode()) {
      console.warn("⚠ DEMO_MODE=true: проверка демо-паролей пропущена — только для демо-стенда");
    }

    const scheduleRepository = new PostgresScheduleRepository(pool);
    const deadlineRepository = new PostgresDeadlineRepository(pool);
    const announcementRepository = new PostgresAnnouncementRepository(pool);
    const storyRepository = new PostgresStoryRepository(pool);
    const quoteRepository = new PostgresQuoteRepository(pool);
    const ratingRepository = new PostgresRatingRepository(pool);
    const roomRepository = new PostgresRoomRepository(pool);
    const indoorMapRepository = new PostgresIndoorMapRepository(pool);
    const demoMode = isDemoMode();
    const requestRepository = new PostgresRequestRepository(pool);
    const canteenMenuRepository = new PostgresCanteenMenuRepository(pool);
    const dishRepository = new PostgresDishRepository(pool);
    const subjectRepository = new PostgresSubjectRepository(pool);
    const deadlineNotificationLogRepository = new PostgresDeadlineNotificationLogRepository(pool);
    const gradeRepository = new PostgresGradeRepository(pool);
    const houseRepository = new PostgresHouseRepository(pool);
    const boardingRepository = new PostgresBoardingRepository(pool);
    const auditRepository = new PostgresAuditRepository(pool);
    const notificationPreferencesRepository = new PostgresNotificationPreferencesRepository(pool);
    const userNotificationRepository = new PostgresUserNotificationRepository(pool);
    const pushNotificationService = new MockPushNotificationService();

    // Список уведомлений на сервере (BE-176); отправка push — отдельно
    const createNotifications = new CreateNotificationsUseCase(userNotificationRepository, notificationPreferencesRepository);
    const notifySubstitution = new NotifySubstitutionUseCase(userRepository, createNotifications);
    const notifyLeaveDecision = new NotifyLeaveDecisionUseCase(boardingRepository, createNotifications);

    const processDeadlineNotificationsUseCase = new ProcessDeadlineNotificationsUseCase(
      deadlineRepository,
      notificationPreferencesRepository,
      deadlineNotificationLogRepository,
      pushNotificationService,
      createNotifications
    );

    const deadlineNotificationWorker = new DeadlineNotificationWorker(processDeadlineNotificationsUseCase);
    deadlineNotificationWorker.start();

    const slaWorker = new ServiceDeskSLAWorker(requestRepository, auditRepository);
    slaWorker.start(60000);

    const boardingHours = getBoardingHours();
    const boardingCurfewWorker = new BoardingCurfewWorker(boardingRepository, auditRepository, boardingHours);
    boardingCurfewWorker.start(300000); // Check every 5 minutes

    const leaveRequestExpiryWorker = new LeaveRequestExpiryWorker(
      boardingRepository,
      auditRepository,
      undefined,
      notifyLeaveDecision
    );
    leaveRequestExpiryWorker.start(); // At startup, then every 15 minutes

    const purgeAuditLogs = new PurgeExpiredAuditLogsUseCase(auditRepository, {
      retentionDays: getAuditRetentionDays(),
    });
    const purgeRatings = new PurgeExpiredRatingsUseCase(ratingRepository, {
      retentionDays: getReviewRetentionDays(),
    });
    const purgeDeletedUsers = new PurgeDeletedUsersUseCase(userRepository, {
      retentionDays: getDeletedUserRetentionDays(),
    });
    const purgeSessions = new PurgeInactiveSessionsUseCase(sessionRepository);
    const purgeNotifications = new PurgeExpiredNotificationsUseCase(userNotificationRepository, {
      retentionDays: getNotificationRetentionDays(),
    });
    const storyMusicDir = getStoryMusicDir();
    const storyMusicStorage = new FileMediaStorage(storyMusicDir);
    const purgeStoryMusic = new PurgeUnusedStoryMusicUseCase(storyRepository, storyMusicStorage);
    const dishPhotoDir = getDishPhotoDir();
    const dishPhotoStorage = new FileMediaStorage(dishPhotoDir);
    const purgeDishPhotos = new PurgeUnusedDishPhotosUseCase(dishRepository, dishPhotoStorage);
    const statisticsRepository = new PostgresStatisticsRepository(pool);
    const statisticsWriters = { spreadsheet: new XlsxSpreadsheet(), pdfReport: new PdfReport() };
    const dataRetentionWorker = new DataRetentionWorker([
      { name: "audit_logs", execute: () => purgeAuditLogs.execute() },
      { name: "ratings", execute: () => purgeRatings.execute() },
      { name: "deleted_users", execute: () => purgeDeletedUsers.execute() },
      { name: "user_sessions", execute: () => purgeSessions.execute() },
      {
        name: "user_activity_days",
        execute: () => statisticsRepository.deleteActivityBefore(addDaysToDateKey(moscowDateKey(new Date()), -ACTIVITY_RETENTION_DAYS)),
      },
      { name: "notifications", execute: () => purgeNotifications.execute() },
      { name: "story_music", execute: () => purgeStoryMusic.execute() },
      { name: "dish_photos", execute: () => purgeDishPhotos.execute() },
    ]);
    dataRetentionWorker.start(); // At startup, then once a day

    const app = express();

    // X-Forwarded-For принимаем только от адресов из TRUST_PROXY_IPS (nginx): иначе прямой заход
    // на порт 3000 с подменённым заголовком обходит rate limit на вход и общий лимит (BE-133)
    app.set('trust proxy', getTrustProxySetting());

    // Security headers
    app.use(securityHeaders()); // helmet + CSP под admin-web/dist (BE-41)

    // CORS configuration
    app.use(cors(corsConfig));

    // Загруженные музыка и фото: без токена и со своим лимитом, вне общего (BE-268)
    app.use("/media", mediaRoutes({ stories: storyMusicDir, dishes: dishPhotoDir }));

    // Общий лимит: по пользователю, без действительного токена — по IP (BE-240)
    app.use(createGeneralRateLimiter());

    app.use(rejectMalformedUrl);

    app.use(jsonBodyParser());

    // Input sanitization
    app.use(sanitizeInput);

    // Logging middleware
    app.use((req, res, next) => {
      console.log(`${req.method} ${maskPath(req.path)}`);
      next();
    });

    // Health check endpoint
    app.use(healthRoutes({ checkDatabase: () => pool.query("SELECT 1"), version: getAppVersion() }));

    // Версия сервера и минимальная версия приложения — публично, до проверки сессии (BE-40)
    app.use("/api/version", versionRoutes({ version: getAppVersion(), minAppVersion: getMinAppVersion() }));

    // Отказы доступа (403) — в серверный лог; до sessionGuard, чтобы видеть и его отказы (BE-95)
    app.use("/api", accessDeniedLogger);

    // Остановка сервера ждёт начатые изменения и их записи в аудит (BE-226)
    app.use("/api", trackPendingMutations);

    // Проверка сессии по состоянию учётки: блокировка, сброс пароля, обязательная смена (ACC-01), отзыв сессии (BE-164)
    app.use("/api", sessionGuard(userRepository, sessionRepository));

    // Лимит на пользователя — после проверки: отозванные сессии его не расходуют (BE-164)
    app.use("/api", createUserRateLimiter());

    // Routes - using PostgreSQL repositories
    app.use("/api/auth", authRoutes(userRepository, sessionRepository));
    app.use("/api/users", userRoutes(userRepository, {
      sessionRepository,
      notificationRepository: notificationPreferencesRepository,
      scheduleRepository,
      gradeRepository,
      deadlineRepository,
    }));
    app.use("/api/schedule", scheduleRoutes(scheduleRepository, userRepository, { roomRepository, demoMode }));
    app.use("/api/deadlines", deadlineRoutes(deadlineRepository, processDeadlineNotificationsUseCase));
    app.use("/api/notifications", notificationRoutes(userNotificationRepository));
    app.use("/api/ratings", ratingRoutes(ratingRepository, userRepository));
    app.use(
      "/api/stories",
      storyRoutes(
        storyRepository,
        auditRepository,
        { storage: storyMusicStorage, publicBaseUrl: getPublicBaseUrl() },
        new XlsxSpreadsheet()
      )
    );
    app.use("/api/quotes", quoteRoutes(quoteRepository, auditRepository, new XlsxSpreadsheet()));
    app.use("/api/announcements", announcementRoutes(announcementRepository, userRepository));
    app.use("/api/rooms", roomRoutes(roomRepository, { demoMode, schedule: { scheduleRepository, userRepository } }));
    app.use("/api/campus", campusRoutes(indoorMapRepository, { demoMode }));
    app.use("/api/requests", requestRoutes(requestRepository, auditRepository));
    app.use("/api/canteen", canteenRoutes(canteenMenuRepository));
    app.use("/api/grades", gradeRoutes(gradeRepository, scheduleRepository, userRepository));
    const surveyRepository = new PostgresSurveyRepository(pool);
    app.use("/api/surveys", surveyRoutes(surveyRepository));
    app.use("/api/statistics", statisticsRoutes(statisticsRepository, statisticsWriters));
    app.use("/api/houses", houseRoutes(houseRepository, {
      audit: auditRepository,
      spreadsheet: new XlsxSpreadsheet(),
    }));
    app.use(
      "/api/boarding",
      boardingRoutes(
        boardingRepository,
        auditRepository,
        { hours: boardingHours, campus: getCampusZone() },
        notifyLeaveDecision,
        new XlsxSpreadsheet()
      )
    );
    app.use(
      "/api/admin",
      adminRoutes({
        userRepository,
        sessionRepository,
        requestRepository,
        ratingRepository,
        announcementRepository,
        subjectRepository,
        scheduleRepository,
        canteenMenuRepository,
        surveyRepository,
        statistics: { repository: statisticsRepository, ...statisticsWriters },
        dishRepository,
        canteenPlanRepository: new PostgresCanteenPlanRepository(pool),
        dishPhotos: { storage: dishPhotoStorage, publicBaseUrl: getPublicBaseUrl() },
        gradeRepository,
        boardingRepository,
        auditRepository,
        boardingHours,
        deadlineRepository,
        notifySubstitution,
        indoorMapRepository,
        spreadsheet: new XlsxSpreadsheet(),
        demoMode,
      })
    );

    // Неизвестный /api/* — 404 JSON; после всех роутов /api, до раздачи админки
    app.use("/api", apiNotFound);

    // Serve static files from admin-web/dist if built
    const adminDistPath = path.join(__dirname, "..", "..", "admin-web", "dist");
    if (fs.existsSync(adminDistPath)) {
      console.log(`Serving Admin Web UI from ${adminDistPath}`);
      app.use(express.static(adminDistPath));
      app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api") || req.path.startsWith("/health")) {
          return next();
        }
        res.sendFile(path.join(adminDistPath, "index.html"));
      });
    }

    app.use(errorHandlerMiddleware);

    const port = process.env.PORT || 3000;
    const server = app.listen(port, () => {
      console.log(`Server running on port ${port}`);
      console.log(`Using PostgreSQL database at ${process.env.DB_HOST}`);
    });

    // Graceful shutdown
    const shutdown = createGracefulShutdown({
      workers: [
        dataRetentionWorker,
        leaveRequestExpiryWorker,
        boardingCurfewWorker,
        slaWorker,
        deadlineNotificationWorker,
      ],
      server,
      waitForPendingAudits,
      countPendingAudits,
      closePool: closeDatabasePool,
    });
    const onSignal = (): void => {
      console.log("\nShutting down gracefully...");
      void shutdown();
    };

    process.on("SIGTERM", onSignal);
    process.on("SIGINT", onSignal);
    registerProcessErrorHandlers(process, { shutdown });

  } catch (error) {
    console.error("Failed to start server:", describeError(error));
    process.exit(1);
  }
}

void startServer();
