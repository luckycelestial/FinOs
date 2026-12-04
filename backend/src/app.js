import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import {
  InMemoryDemoRepository,
  InMemoryEventRepository
} from './repositories/demoDataRepository.js';
import {
  PostgresFinosRepository,
  PostgresEventRepository
} from './repositories/postgresRepository.js';
import { DemoFinancialProvider } from './providers/demoFinancialProvider.js';
import { createV1Router } from './routes/v1Routes.js';
import { demoGuard } from './middleware/demoGuard.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp(overrides = {}) {
  const config = overrides.env || env;
  const profileRepo = overrides.profileRepo || new InMemoryDemoRepository();
  const eventRepo = overrides.eventRepo || new InMemoryEventRepository(profileRepo);
  const financialProvider =
    overrides.financialProvider || new DemoFinancialProvider(profileRepo, eventRepo);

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
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type']
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(demoGuard);

  app.use(
    '/api/v1',
    createV1Router({
      profileRepo,
      eventRepo,
      financialProvider,
      configVersion: config.CONFIG_VERSION
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, profileRepo, eventRepo, financialProvider };
}

export async function createConfiguredApp(overrides = {}) {
  const config = overrides.env || env;
  if (config.DATABASE_URL && !overrides.profileRepo) {
    const pgRepo = new PostgresFinosRepository(config.DATABASE_URL);
    await pgRepo.initAndSeedIfEmpty();
    const pgEvents = new PostgresEventRepository(pgRepo);
    return createApp({
      ...overrides,
      env: config,
      profileRepo: pgRepo,
      eventRepo: pgEvents
    });
  }
  return createApp(overrides);
}
