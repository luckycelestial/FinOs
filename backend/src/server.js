import { env } from './config/env.js';
import { createConfiguredApp } from './app.js';

const { app, profileRepo } = await createConfiguredApp();

app.listen(env.PORT, '0.0.0.0', () => {
  console.log(
    `[FinOS Context Engine] Demo API listening on http://0.0.0.0:${env.PORT}/api/v1 (env=${env.NODE_ENV}, storage=${profileRepo.storageType || 'memory'})`
  );
});
