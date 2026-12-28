import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { loadServerConfig } from './server/config.ts';

async function startServer() {
  const config = loadServerConfig();
  const { app, tempManager, jobQueue } = createApiApp({ config });
  const httpServer = http.createServer(app);

  // Clean up stale temporary job directories and stray files older than 24 hours on startup.
  void tempManager.sweepOlderThan(24 * 60 * 60 * 1000);

  let viteCloser: (() => Promise<void>) | null = null;
  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : { server: httpServer },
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

  let shuttingDown = false;

  const cleanupResources = async () => {
    await jobQueue.shutdown(2000);
    if (viteCloser) {
      await viteCloser();
      viteCloser = null;
    }
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };

  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[alking-studio] Received ${signal}, shutting down gracefully...`);
    try {
      await cleanupResources();
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGTERM', () => void handleShutdown('SIGTERM'));
  process.once('SIGINT', () => void handleShutdown('SIGINT'));

  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        httpServer.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        console.log(
          `[alking-studio] ${config.nodeEnv} server listening on http://${config.host}:${config.port}`,
        );
        resolve();
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(config.port, config.host);
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'EADDRINUSE') {
      console.error(
        `[alking-studio] Port ${config.port} on ${config.host} is already in use. Set PORT=<port> or stop the conflicting process.`,
      );
    } else if (code === 'EACCES') {
      console.error(
        `[alking-studio] Permission denied binding to ${config.host}:${config.port}.`,
      );
    }
    await cleanupResources().catch(() => {});
    throw err;
  }
}

void startServer().catch((err) => {
  console.error('[alking-studio] Failed to start server:', err);
  process.exit(1);
});
