import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import {
  InMemoryDemoRepository,
  InMemoryEventRepository
} from './repositories/demoDataRepository.js';
import {
  PostgresFinosRepository,
  PostgresEventRepository
} from './repositories/postgresRepository.js';
import {
  Neo4jGraphRepository,
  InMemoryGraphRepository
} from './repositories/neo4jGraphRepository.js';
import { DemoFinancialProvider } from './providers/demoFinancialProvider.js';
import { createV1Router } from './routes/v1Routes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createIngestRouter } from './ingestion/ingestRouter.js';
import { AuthService } from './security/authService.js';
import { KeyManager } from './security/keyManager.js';
import { createKmsProvider } from './security/kmsProvider.js';
import { attachAuthContext, requireCsrf } from './security/authMiddleware.js';
import { demoGuard } from './middleware/demoGuard.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { MetricsCollector } from './domain/metricsCollector.js';

export function createApp(overrides = {}) {
  const config = overrides.env || env;
  const profileRepo = overrides.profileRepo || new InMemoryDemoRepository();
  const eventRepo = overrides.eventRepo || new InMemoryEventRepository(profileRepo);
  const graphRepo = overrides.graphRepo || new InMemoryGraphRepository();
  const financialProvider =
    overrides.financialProvider || new DemoFinancialProvider(profileRepo, eventRepo);
  const metrics = overrides.metrics || new MetricsCollector();
  const authService =
    overrides.authService ||
    new AuthService({
      pool: profileRepo.pool || null,
      profileRepo,
      env: config
    });
  const keyManager =
    overrides.keyManager ||
    new KeyManager({
      pool: profileRepo.pool || null,
      kmsProvider: createKmsProvider(config),
      authService
    });
  if (typeof profileRepo.setKeyManager === 'function') {
    profileRepo.setKeyManager(keyManager);
  }

  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        const isLocalDevOrigin =
          config.NODE_ENV === 'development' &&
          origin &&
          /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/.test(
            origin
          );
        if (!origin || config.corsOrigins.includes(origin) || isLocalDevOrigin) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Correlation-Id']
    })
  );

  app.use(cookieParser());
  const jsonParser = express.json({ limit: '256kb' });
  app.use((req, res, next) => {
    if (req.path === '/v1/ingest/webhook' || req.path === '/api/v1/ingest/webhook') {
      return next();
    }
    return jsonParser(req, res, next);
  });
  app.use(attachAuthContext(authService));
  app.use(requireCsrf(authService));
  app.use((req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      metrics.recordRequest(performance.now() - start, res.statusCode);
    });
    next();
  });
  app.use(demoGuard);

  app.use(
    '/v1/ingest',
    createIngestRouter({ profileRepo, authService, env: config })
  );
  app.use(
    '/api/v1/ingest',
    createIngestRouter({ profileRepo, authService, env: config })
  );

  app.use(
    '/api/v1',
    createAuthRouter({ authService, env: config })
  );

  app.use(
    '/api/v1',
    createV1Router({
      profileRepo,
      eventRepo,
      graphRepo,
      financialProvider,
      authService,
      keyManager,
      metrics,
      configVersion: config.CONFIG_VERSION
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, profileRepo, eventRepo, graphRepo, financialProvider, authService, keyManager };
}

export async function createConfiguredApp(overrides = {}) {
  const config = overrides.env || env;
  let profileRepo = overrides.profileRepo;
  let eventRepo = overrides.eventRepo;
  let graphRepo = overrides.graphRepo;

  if (config.DATABASE_URL && !profileRepo) {
    const pgRepo = new PostgresFinosRepository(config.DATABASE_URL);
    await pgRepo.initAndSeedIfEmpty();
    profileRepo = pgRepo;
    eventRepo = new PostgresEventRepository(pgRepo);
  }

  if (config.NEO4J_URI && config.NEO4J_PASSWORD && !graphRepo) {
    try {
      const neoRepo = new Neo4jGraphRepository(
        config.NEO4J_URI,
        config.NEO4J_USER || 'neo4j',
        config.NEO4J_PASSWORD
      );
      await neoRepo.initAndSeedIfEmpty();
      graphRepo = neoRepo;
    } catch (err) {
      console.warn('[FinOS] Neo4j unavailable, using in-memory graph fallback:', err.message);
      graphRepo = new InMemoryGraphRepository();
    }
  }

  return createApp({
    ...overrides,
    env: config,
    profileRepo,
    eventRepo,
    graphRepo
  });
}
