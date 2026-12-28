import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { loadServerConfig } from './server/config.ts';

async function startServer() {
  const config = loadServerConfig();
  const { app, tempManager, jobQueue } = createApiApp({ config });

  // Clean up stale temporary job directories and stray files older than 24 hours on startup.
  void tempManager.sweepOlderThan(24 * 60 * 60 * 1000);

  let viteCloser: (() => Promise<void>) | null = null;
  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    viteCloser = () => vite.close();
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = app.listen(config.port, config.host, () => {
    console.log(
      `[alking-studio] ${config.nodeEnv} server listening on http://${config.host}:${config.port}`,
    );
  });

  let shuttingDown = false;
  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[alking-studio] Received ${signal}, shutting down gracefully...`);
    try {
      await jobQueue.shutdown(2000);
      if (viteCloser) await viteCloser();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGTERM', () => void handleShutdown('SIGTERM'));
  process.once('SIGINT', () => void handleShutdown('SIGINT'));
}

void startServer().catch((err) => {
  console.error('[alking-studio] Failed to start server:', err);
  process.exit(1);
});
