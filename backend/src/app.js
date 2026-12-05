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
import {
  Neo4jGraphRepository,
  InMemoryGraphRepository
} from './repositories/neo4jGraphRepository.js';
import { DemoFinancialProvider } from './providers/demoFinancialProvider.js';
import { createV1Router } from './routes/v1Routes.js';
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
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type']
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use((req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      metrics.recordRequest(performance.now() - start, res.statusCode);
    });
    next();
  });
  app.use(demoGuard);

  app.use(
    '/api/v1',
    createV1Router({
      profileRepo,
      eventRepo,
      graphRepo,
      financialProvider,
      metrics,
      configVersion: config.CONFIG_VERSION
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, profileRepo, eventRepo, graphRepo, financialProvider };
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
