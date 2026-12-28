import path from 'node:path';

export interface ServerConfig {
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  port: number;
  host: string;
  bodyLimit: string;
  tempRootDir: string;
  jobsSnapshotPath: string;
  jobConcurrency: number;
  jobTimeoutMs: number;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawEnv = env.NODE_ENV;
  const nodeEnv =
    rawEnv === 'production' || rawEnv === 'test' ? rawEnv : 'development';
  const parsedPort = Number.parseInt(env.PORT ?? '3000', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const parsedConcurrency = Number.parseInt(env.ALKING_JOB_CONCURRENCY ?? '2', 10);
  const parsedTimeout = Number.parseInt(env.ALKING_JOB_TIMEOUT_MS ?? '30000', 10);

  const cwd = process.cwd();
  const tempRootDir = env.ALKING_TEMP_DIR
    ? path.resolve(env.ALKING_TEMP_DIR)
    : path.resolve(cwd, '.alking-tmp');
  const jobsSnapshotPath = env.ALKING_JOBS_FILE
    ? path.resolve(env.ALKING_JOBS_FILE)
    : path.resolve(cwd, '.alking-data', 'jobs.json');

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    // Defaults to 0.0.0.0 for the isolated container/preview runtime.
    // Set HOST=127.0.0.1 for local-only desktop runs; before any LAN or public
    // deployment, place behind authenticated reverse proxy with rate limiting.
    port,
    host: env.HOST ?? '0.0.0.0',
    bodyLimit: '1mb',
    tempRootDir,
    jobsSnapshotPath,
    jobConcurrency:
      Number.isFinite(parsedConcurrency) && parsedConcurrency >= 1
        ? Math.min(parsedConcurrency, 8)
        : 2,
    jobTimeoutMs:
      Number.isFinite(parsedTimeout) && parsedTimeout >= 1000
        ? Math.min(parsedTimeout, 300_000)
        : 30_000,
  };
}
