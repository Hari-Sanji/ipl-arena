import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { connectStore, flushAll } from './store.js';
import { ensureAdmin } from './auth.js';
import { seedPlayers } from './players.js';
import { RoomManager } from './auction/engine.js';
import { buildRouter } from './routes.js';
import { attachSockets } from './socket.js';

export async function createServer() {
  await connectStore();
  await ensureAdmin();
  await seedPlayers();

  const app = express();
  const server = http.createServer(app);
  const corsOptions = { origin: config.clientOrigins, credentials: true };
  const io = new Server(server, { cors: corsOptions, pingInterval: 10000, pingTimeout: 8000 });
  const manager = new RoomManager();
  await manager.init(io);

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          workerSrc: ["'self'", 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:', ...config.clientOrigins],
        },
      },
    }),
  );
  app.use(compression());
  app.use(cors(corsOptions));
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', buildRouter(manager));

  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api|socket\.io).*/, (req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  attachSockets(io, manager);
  return { app, server, io, manager };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const { server } = await createServer();
  server.listen(config.port, () => console.log(`IPL ARENA server running on http://localhost:${config.port}`));
  const stop = () => {
    flushAll();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
