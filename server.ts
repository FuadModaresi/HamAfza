import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/routes.ts';
import { attachRealtimeWebSocketServer } from './server/realtime.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  attachRealtimeWebSocketServer(httpServer);

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Ham Afza server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ham Afza server:', err);
  process.exit(1);
});
