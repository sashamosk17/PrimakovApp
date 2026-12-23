import express from 'express';
import request from 'supertest';
import { versionRoutes } from '../../src/presentation/routes/versionRoutes';
import { sessionGuard } from '../../src/presentation/middleware/sessionGuardMiddleware';
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { MockUserRepository } from '../../src/infrastructure/database/mock/MockUserRepository';

describe('GET /api/version', () => {
  const buildApp = () => {
    const app = express();
    app.use(express.json());
    app.use('/api/version', versionRoutes({ version: '3.1.4', minAppVersion: '2.0.0' }));
    app.use('/api', sessionGuard(new MockUserRepository(), new MockSessionRepository()));
    return app;
  };

  it('отдаёт версию сервера и минимальную версию приложения', async () => {
    const res = await request(buildApp()).get('/api/version');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ version: '3.1.4', minAppVersion: '2.0.0' });
  });

  it('доступен без токена: старый клиент узнаёт о несовместимости до входа', async () => {
    const res = await request(buildApp()).get('/api/version').set('Authorization', 'Bearer expired.invalid.token');

    expect(res.status).toBe(200);
    expect(res.body.minAppVersion).toBe('2.0.0');
  });

  it('другие методы не поддерживаются', async () => {
    const res = await request(buildApp()).post('/api/version').send({ version: '9.9.9' });

    expect(res.status).toBe(404);
  });
});
